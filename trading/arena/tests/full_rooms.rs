//! Local Soroban host tests. Entries share one ledger timestamp but execute
//! sequentially. Authorization is mocked. The vault, asset, arena and signed
//! prices exercise the actual contracts with disposable test data.
use ed25519_dalek::{Signer, SigningKey};
use mirage_arena::{Arena, ArenaClient};
use mirage_bay::{Bay, BayClient};
use soroban_sdk::{
    testutils::{Address as _, Ledger},
    token::{StellarAssetClient, TokenClient},
    xdr::ToXdr,
    Address, BytesN, Env, Vec,
};

const START: u64 = 600;
const SCALE: i128 = 10_000;
const WELCOME: i128 = 10_000;
const RESERVE: i128 = 500_000 * SCALE;

struct Table {
    env: Env,
    vault: Address,
    asset: Address,
    players: [Address; 20],
    extra: Address,
}

impl Table {
    fn new() -> Self {
        let env = Env::default();
        env.mock_all_auths();
        env.ledger().set_timestamp(START - 30);
        let asset = env
            .register_stellar_asset_contract_v2(Address::generate(&env))
            .address();
        let vault = env.register(Bay, (asset.clone(),));
        StellarAssetClient::new(&env, &asset).mint(&vault, &RESERVE);
        let bay = BayClient::new(&env, &vault);
        let claim = || {
            let who = Address::generate(&env);
            assert_eq!(bay.claim(&who), WELCOME);
            who
        };
        let players = std::array::from_fn(|_| claim());
        let extra = claim();
        Self {
            env,
            vault,
            asset,
            players,
            extra,
        }
    }

    fn assert_reconciled(&self) {
        let (idle, _, reserve, owed, ..) =
            BayClient::new(&self.env, &self.vault).status(&self.extra);
        assert_eq!(idle.unwrap().balance, WELCOME);
        assert_eq!(reserve, RESERVE);
        assert_eq!(owed, 21 * WELCOME);
    }
}

fn full_arena(game: u32, stake: i128, minutes: u64, leverage: u32) {
    let t = Table::new();
    let e = &t.env;
    let bay = BayClient::new(e, &t.vault);
    let token = TokenClient::new(e, &t.asset);
    let oracle = SigningKey::from_bytes(&[7; 32]);
    let public = BytesN::from_array(e, oracle.verifying_key().as_bytes());
    let id = e.register(Arena, (t.vault.clone(), t.asset.clone(), public));
    let arena = ArenaClient::new(e, &id);
    let sign = |ts: u64, close: u32| {
        let bar = (ts, 100_000u32, close, 100_000u32, close);
        let payload = (id.clone(), bar).to_xdr(e).to_buffer::<256>();
        let sig = oracle.sign(payload.as_slice()).to_bytes();
        (bar, BytesN::from_array(e, &sig))
    };
    let recent = sign(START - 120, 100_000);

    // Seven longs win, including the last seat. Neither pool divides evenly.
    for (i, who) in t.players.iter().enumerate() {
        let side = u32::from(i % 3 != 1);
        assert_eq!(
            arena.join(who, &game, &START, &side, &leverage, &recent),
            stake
        );
        if i == 0 {
            assert!(arena
                .try_join(who, &game, &START, &side, &leverage, &recent)
                .is_err());
        }
        assert_eq!(bay.status(who).0.unwrap().balance, WELCOME - stake);
    }
    assert!(arena
        .try_join(&t.extra, &game, &START, &0, &leverage, &recent)
        .is_err());
    let (_, start, joined, room) = arena.lobby(&t.extra, &game);
    assert_eq!(start, START);
    assert!(!joined);
    assert_eq!(room.seats.len(), 20);
    let pool = 20 * stake;
    assert_eq!(token.balance(&id), pool * SCALE);

    let mut prices = Vec::new(e);
    for minute in 0..minutes {
        let close = if minute + 1 == minutes {
            100_100
        } else {
            100_000
        };
        prices.push_back(sign(START + minute * 60, close));
    }
    e.ledger().set_timestamp(START + minutes * 60);

    // Collect in reverse order. Remainders still go to the earliest winning seats.
    let mut paid = 0;
    for (i, who) in t.players.iter().enumerate().rev() {
        let expected = if i % 3 == 1 {
            pool / 7 + i128::from((i / 3) < (pool % 7) as usize)
        } else {
            0
        };
        assert_eq!(arena.collect(who, &game, &START, &prices), expected);
        prices = Vec::new(e);
        assert!(!arena.lobby(who, &game).2);
        assert_eq!(
            bay.status(who).0.unwrap().balance,
            WELCOME - stake + expected
        );
        assert_eq!(token.balance(who), 0);
        paid += expected;
    }
    assert!(arena
        .try_collect(&t.players[0], &game, &START, &prices)
        .is_err());
    assert_eq!(paid, pool);
    assert_eq!(token.balance(&id), 0);
    t.assert_reconciled();
}

#[test]
fn liquidation_royale_twenty_seats() {
    full_arena(7, 1000, 3, 1000);
}

#[test]
fn bull_vs_bear_twenty_seats() {
    full_arena(8, 100, 1, 1);
}

#[test]
fn midnight_derby_twenty_tickets() {
    let t = Table::new();
    let bay = BayClient::new(&t.env, &t.vault);
    let race_id = START / 60 - 1;
    // Five equal tickets per runner. The winner pays 4× regardless of the draw.
    for (i, who) in t.players.iter().enumerate() {
        let pick = i as u32 % 4;
        assert_eq!(bay.enter(who, &race_id, &pick, &100), START);
        if i == 0 {
            assert!(bay.try_enter(who, &race_id, &pick, &100).is_err());
        }
        assert_eq!(bay.status(who).0.unwrap().balance, WELCOME - 100);
    }
    assert!(bay.try_enter(&t.extra, &race_id, &0, &100).is_err());
    let race = bay.status(&t.extra).5;
    assert_eq!(race.count, 20);
    assert_eq!(race.pool, soroban_sdk::vec![&t.env, 500i128, 500, 500, 500]);
    assert!(bay.try_settle(&t.players[0]).is_err());
    t.env.ledger().set_timestamp(START);
    let mut winner = None;
    let mut paid = 0;
    for (i, who) in t.players.iter().enumerate() {
        let receipt = bay.settle(who);
        let draw = receipt.draw.first().unwrap();
        assert!(draw < 4);
        assert_eq!(draw, *winner.get_or_insert(draw));
        let expected = if i as u32 % 4 == draw { 400 } else { 0 };
        assert_eq!(receipt.paid, expected);
        assert_eq!(receipt.balance, WELCOME - 100 + expected);
        let player = bay.status(who).0.unwrap();
        assert_eq!(player.balance, receipt.balance);
        assert_eq!(player.ticket, 0);
        paid += receipt.paid;
    }
    assert!(bay.try_settle(&t.players[0]).is_err());
    assert_eq!(paid, 2000);
    t.assert_reconciled();
}
