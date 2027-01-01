use super::*;
use ed25519_dalek::{Signer, SigningKey};
use mirage_bay::{Bay, BayClient};
use soroban_sdk::{
    symbol_short,
    testutils::{Address as _, Ledger},
    token::StellarAssetClient,
    vec,
    xdr::FromXdr,
    Bytes,
};

// Isolated host tests use deterministic dummy operators and mock user authorization.
// The actual BAY vault, token transfers, settlement math and signatures all run.
const START: u64 = 600;
const RECENT: Bar = (480, 115470, 115470, 115470, 115470);
fn key(i: u32) -> SigningKey {
    SigningKey::from_bytes(&[i as u8 + 1; 32])
}
fn committee(e: &Env) -> Vec<BytesN<32>> {
    let mut out = Vec::new(e);
    for i in 0..3 {
        out.push_back(BytesN::from_array(e, key(i).verifying_key().as_bytes()));
    }
    out
}
fn sign(e: &Env, id: &Address, bar: Bar, indexes: &[u32]) -> Signed {
    let bytes = (id.clone(), bar).to_xdr(e).to_buffer::<256>();
    let mut votes = Vec::new(e);
    for &i in indexes {
        let sig = key(i).sign(bytes.as_slice()).to_bytes();
        votes.push_back((i, BytesN::from_array(e, &sig)));
    }
    (bar, votes)
}

struct Game {
    env: Env,
    arena: Address,
    vault: Address,
    long: Address,
    short: Address,
}
impl Game {
    fn new() -> Self {
        let e = Env::default();
        e.mock_all_auths();
        e.ledger().set_timestamp(570);
        let asset = e
            .register_stellar_asset_contract_v2(Address::generate(&e))
            .address();
        let vault = e.register(Bay, (asset.clone(),));
        StellarAssetClient::new(&e, &asset).mint(&vault, &(50_000 * SCALE));
        // Same isolated fixture contract address as the JS test (32 bytes of 0x04).
        let arena = e.register_at(
            &Address::from_str(
                &e,
                "CACAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQCAINCW",
            ),
            Arena,
            (vault.clone(), asset, symbol_short!("XLM"), committee(&e)),
        );
        let long = Address::generate(&e);
        let short = Address::generate(&e);
        let bay = BayClient::new(&e, &vault);
        bay.claim(&long);
        bay.claim(&short);
        Self {
            env: e,
            arena,
            vault,
            long,
            short,
        }
    }
    fn client(&self) -> ArenaClient<'_> {
        ArenaClient::new(&self.env, &self.arena)
    }
    fn balance(&self, who: &Address) -> i128 {
        BayClient::new(&self.env, &self.vault)
            .status(who)
            .0
            .unwrap()
            .balance
    }
    fn open(&self) {
        let recent = sign(&self.env, &self.arena, RECENT, &[0, 2]);
        let client = self.client();
        client.join(&self.long, &7, &START, &0, &1000, &recent);
        client.join(&self.short, &7, &START, &1, &2000, &recent);
        assert_eq!(self.balance(&self.long), 9000);
        assert_eq!(self.balance(&self.short), 9000);
    }
}

#[test]
fn javascript_operator_quorum_admits_a_player() {
    let g = Game::new();
    let raw = hex::decode(include_str!("entry.xdr.hex").trim()).unwrap();
    let signed = Signed::from_xdr(&g.env, &Bytes::from_slice(&g.env, &raw)).unwrap();
    assert_eq!(signed.0, RECENT);
    assert_eq!(
        g.client().join(&g.long, &7, &START, &0, &1000, &signed),
        1000
    );
    assert_eq!(g.balance(&g.long), 9000);
}

#[test]
#[should_panic(expected = "duplicate operator")]
fn duplicate_committee_member_rejected() {
    let e = Env::default();
    let mut keys = committee(&e);
    keys.set(2, keys.get(0).unwrap());
    e.register(
        Arena,
        (
            Address::generate(&e),
            Address::generate(&e),
            symbol_short!("XLM"),
            keys,
        ),
    );
}

#[test]
fn entry_requires_two_distinct_attestations_for_this_market_and_bar() {
    let g = Game::new();
    let e = &g.env;
    let client = g.client();
    assert_eq!(client.committee().oracles, committee(e));
    let mut changed = sign(e, &g.arena, RECENT, &[0, 1]);
    changed.0 .2 += 1;
    for invalid in [
        sign(e, &g.arena, RECENT, &[0]),
        sign(e, &g.arena, RECENT, &[1, 1]),
        sign(e, &g.arena, RECENT, &[0, 3]),
        sign(e, &Address::generate(e), RECENT, &[0, 1]),
        changed,
    ] {
        assert!(client
            .try_join(&g.long, &7, &START, &0, &1000, &invalid)
            .is_err());
        assert_eq!(g.balance(&g.long), 10000);
    }
    g.open();
}

#[test]
fn three_candles_two_signers_each_and_one_shared_result() {
    let g = Game::new();
    g.open();
    let e = &g.env;
    e.ledger().set_timestamp(START + 185);
    let client = g.client();
    let flat = (START, 115470, 115470, 115470, 115470);
    let second = (START + 60, 115470, 115470, 115470, 115470);
    let third = (START + 120, 115546, 115560, 115546, 115560);
    let mut bars = vec![
        e,
        sign(e, &g.arena, flat, &[0, 1]),
        sign(e, &g.arena, second, &[1, 2]),
        sign(e, &g.arena, third, &[2]),
    ];
    assert!(client.try_collect(&g.short, &7, &START, &bars).is_err());
    assert_eq!(client.lobby(&g.short, &7).3.bars.len(), 0);
    bars.set(2, sign(e, &g.arena, third, &[0, 2]));
    assert_eq!(client.collect(&g.short, &7, &START, &bars), 0);
    assert_eq!(client.collect(&g.long, &7, &START, &Vec::new(e)), 2000);
    assert_eq!(g.balance(&g.long), 11000);
    assert_eq!(g.balance(&g.short), 9000);
}

#[test]
fn missing_quorum_allows_refund_exactly_fifteen_minutes_after_close() {
    let g = Game::new();
    g.open();
    let e = &g.env;
    let client = g.client();
    let no_bars = Vec::new(e);
    e.ledger().set_timestamp(START + 180 + 899);
    assert!(client.try_collect(&g.long, &7, &START, &no_bars).is_err());
    e.ledger().set_timestamp(START + 180 + 900);
    for who in [&g.long, &g.short] {
        assert_eq!(client.collect(who, &7, &START, &no_bars), 1000);
        assert_eq!(g.balance(who), 10000);
        assert!(client.try_collect(who, &7, &START, &no_bars).is_err());
    }
}
