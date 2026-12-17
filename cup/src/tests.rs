use super::*;
use soroban_sdk::testutils::{Address as _, Ledger};
#[contract]
struct MockVault;
#[contractimpl]
impl MockVault {
    pub fn session(_e: Env, player_id: Address) -> Option<Session> {
        Some(Session {
            signer: player_id,
            budget: 0,
            remaining: 0,
            expires: 10000,
        })
    }
}
const VECTORS: &[u8; 584] = include_bytes!("test.bin");
fn rider(e: &Env, i: usize) -> (Address, BytesN<32>, u32, BytesN<256>) {
    let p = Address::from_str(
        e,
        [
            "CBL3KFXSJLYPBDBJ4OWI75BNTPROOMXKYACPN44KTM73JNWMJXCKKZSY",
            "CBWYIALD5FR7JDUD63FCX6RT3KBYO5F4HVRMXFMMA4UHZGOJ3BSD76FN",
        ][i],
    );
    let v = &VECTORS[i * 292..];
    (
        p,
        BytesN::from_array(e, v[..32].try_into().unwrap()),
        u32::from_be_bytes(v[32..36].try_into().unwrap()),
        BytesN::from_array(e, v[36..292].try_into().unwrap()),
    )
}
fn setup(e: &Env) -> (Address, Address) {
    e.mock_all_auths();
    let asset = e
        .register_stellar_asset_contract_v2(Address::generate(e))
        .address();
    let vault = e.register(MockVault, ());
    let cup = e.register(Cup, (vault, asset.clone()));
    token::StellarAssetClient::new(e, &asset).mint(&cup, &PRIZE);
    (cup, asset)
}
#[test]
fn proof_is_bound_to_pace_player_and_race() {
    let e = Env::default();
    let (id, asset) = setup(&e);
    let c = CupClient::new(&e, &id);
    let (a, lock, x, p) = rider(&e, 0);
    let (b, lock2, y, q) = rider(&e, 1);
    c.enter(&123, &a, &2, &true, &lock);
    assert_eq!(c.waiting(&2), 123);
    assert!(c.try_enter(&123, &a, &2, &true, &lock).is_err());
    assert!(c.try_reveal(&123, &a, &x, &p).is_err());
    c.enter(&123, &b, &2, &true, &lock2);
    assert_eq!(c.waiting(&2), 0);
    assert_eq!(c.board().locked, PRIZE);
    assert!(c.try_reveal(&123, &a, &(x + 1), &p).is_err());
    assert!(c.try_reveal(&123, &b, &x, &p).is_err());
    assert!(!verify::check(&e, &a, 456, &lock, x, &p));
    c.reveal(&123, &a, &x, &p);
    assert!(c.try_reveal(&123, &a, &x, &p).is_err());
    c.reveal(&123, &b, &y, &q);
    let t = token::Client::new(&e, &asset);
    assert_eq!(t.balance(&a), 0);
    assert_eq!(t.balance(&b), PRIZE);
    assert_eq!(c.board().pool, 0);
    assert_eq!(c.board().awarded, PRIZE);
    assert_eq!(c.seat(&a), 0);
    assert!(c.try_reveal(&123, &b, &y, &q).is_err());
    assert!(c.try_enter(&124, &b, &2, &true, &lock2).is_err());
}
#[test]
fn timeout_releases_or_pays_once() {
    let e = Env::default();
    let (id, _) = setup(&e);
    let c = CupClient::new(&e, &id);
    let (a, lock, x, p) = rider(&e, 0);
    let (b, lock2, _, _) = rider(&e, 1);
    c.enter(&122, &a, &4, &true, &lock);
    assert!(c.try_timeout(&122).is_err());
    e.ledger().set_timestamp(400);
    c.timeout(&122);
    assert_eq!(c.board().locked, 0);
    assert_eq!(c.race(&122).unwrap().stage, 3);
    c.enter(&123, &a, &2, &false, &lock);
    c.enter(&123, &b, &2, &false, &lock2);
    c.reveal(&123, &a, &x, &p);
    e.ledger().set_timestamp(600);
    c.timeout(&123);
    assert_eq!(c.race(&123).unwrap().riders.get(0).unwrap().paid, PRIZE);
    assert!(c.try_timeout(&123).is_err());
}
