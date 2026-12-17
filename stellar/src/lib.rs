#![no_std]
use soroban_sdk::{
    contract, contractevent, contractimpl, contracttype, token, Address, BytesN, Env, String,
};

const NETWORK: [u8; 32] = [
    0xce, 0xe0, 0x30, 0x2d, 0x59, 0x84, 0x4d, 0x32, 0xbd, 0xca, 0x91, 0x5c, 0x82, 0x03, 0xdd, 0x44,
    0xb3, 0x3f, 0xbb, 0x7e, 0xdc, 0x19, 0x05, 0x1e, 0xa3, 0x7a, 0xbe, 0xdf, 0x28, 0xec, 0xd4, 0x72,
];
const CAP: i128 = 100_000_000;
const RATE: i128 = 10_000; // stroops per whole BAY
const BONUS: i128 = 10_000;
const MAX: [i128; 7] = [5, 60, 2, 3, 36, 5, 10];

#[contracttype]
enum Key {
    State,
    Player(Address),
    Pass(Address),
    Bet(u64),
}
#[contracttype]
#[derive(Clone)]
struct State {
    operator: Address,
    xlm: Address,
    circulating: i128,
    locked: i128,
    promos: i128,
    hour: u64,
    used: u32,
    next: u64,
}
#[contracttype]
#[derive(Clone, Default)]
struct Player {
    chips: i128,
    claimed: bool,
}
#[contracttype]
#[derive(Clone)]
pub struct Session {
    pub signer: Address,
    pub budget: i128,
    pub remaining: u32,
    pub expires: u64,
}
#[contracttype]
#[derive(Clone)]
pub struct Bet {
    pub player: Address,
    pub game: u32,
    pub stake: i128,
    pub maximum: i128,
    pub deadline: u64,
}
#[contracttype]
#[derive(Clone)]
pub struct Treasury {
    pub reserve_stroops: i128,
    pub circulating: i128,
    pub liabilities: i128,
    pub bonus_left: i128,
    pub free_bay: i128,
    pub inventory: i128,
}

#[contractevent(data_format = "single-value")]
pub struct Closed {
    #[topic]
    pub id: u64,
    #[topic]
    pub player: Address,
    pub value: i128,
}
#[contractevent(data_format = "single-value")]
pub struct Welcome {
    #[topic]
    pub player: Address,
    pub value: i128,
}
#[contractevent(data_format = "single-value")]
pub struct Buy {
    #[topic]
    pub player: Address,
    pub value: i128,
}
#[contractevent(data_format = "single-value")]
pub struct Redeem {
    #[topic]
    pub player: Address,
    pub value: i128,
}
#[contractevent(data_format = "single-value")]
pub struct Wager {
    #[topic]
    pub id: u64,
    pub value: Bet,
}

#[contract]
pub struct Vault;
fn state(e: &Env) -> State {
    e.storage().instance().get(&Key::State).unwrap()
}
fn player(e: &Env, p: &Address) -> Player {
    e.storage()
        .persistent()
        .get(&Key::Player(p.clone()))
        .unwrap_or_default()
}
fn token_client<'a>(e: &'a Env, s: &State) -> token::TokenClient<'a> {
    token::TokenClient::new(e, &s.xlm)
}
fn report(e: &Env, s: &State) -> Treasury {
    let x = token_client(e, s).balance(&e.current_contract_address());
    let inventory = CAP - s.circulating;
    Treasury {
        reserve_stroops: x,
        circulating: s.circulating,
        liabilities: s.locked,
        bonus_left: s.promos,
        free_bay: core::cmp::min(x / RATE, CAP) - s.circulating - s.locked - s.promos,
        inventory,
    }
}
// Each completed mutation must preserve backing for wallet balances,
// maximum gross unsettled payouts and the unallocated promotional reserve.
fn save(e: &Env, s: &State, p: &Address, a: &Player) {
    assert!(
        a.chips >= 0 && s.circulating >= 0 && s.locked >= 0 && report(e, s).free_bay >= 0,
        "insufficient backing"
    );
    e.storage().instance().set(&Key::State, s);
    e.storage().persistent().set(&Key::Player(p.clone()), a);
}
fn finish(e: &Env, mut s: State, id: u64, b: Bet, payout: i128) {
    assert!(payout >= 0 && payout <= b.maximum, "invalid payout");
    let mut a = player(e, &b.player);
    a.chips += payout;
    s.circulating += payout;
    s.locked -= b.maximum;
    e.storage().persistent().remove(&Key::Bet(id));
    save(e, &s, &b.player, &a);
    Closed {
        id,
        player: b.player,
        value: payout,
    }
    .publish(e);
}

#[contractimpl]
impl Vault {
    pub fn __constructor(e: Env, operator: Address, xlm: Address) {
        assert!(
            e.ledger().network_id() == BytesN::from_array(&e, &NETWORK),
            "testnet only"
        );
        assert!(
            operator != xlm && operator != e.current_contract_address(),
            "invalid operator"
        );
        // Asset XDR for native XLM is the 4-byte ASSET_TYPE_NATIVE discriminant.
        // Host tests substitute a mintable test SAC as their mock reserve.
        #[cfg(not(test))]
        assert!(
            xlm == e
                .deployer()
                .with_stellar_asset(soroban_sdk::Bytes::from_slice(&e, &[0; 4]))
                .deployed_address(),
            "native XLM only"
        );
        e.storage().instance().set(
            &Key::State,
            &State {
                operator,
                xlm,
                circulating: 0,
                locked: 0,
                promos: 2_000_000,
                hour: 0,
                used: 0,
                next: 0,
            },
        );
    }
    pub fn name(e: Env) -> String {
        String::from_str(&e, "Orbit Royale Chip")
    }
    pub fn symbol(e: Env) -> String {
        String::from_str(&e, "BAY")
    }
    pub fn decimals() -> u32 {
        0
    }
    pub fn balance(e: Env, player_id: Address) -> i128 {
        player(&e, &player_id).chips
    }
    pub fn claimed(e: Env, player_id: Address) -> bool {
        player(&e, &player_id).claimed
    }
    pub fn treasury(e: Env) -> Treasury {
        report(&e, &state(&e))
    }
    pub fn claim(e: Env, player_id: Address) {
        player_id.require_auth();
        let mut s = state(&e);
        let mut a = player(&e, &player_id);
        assert!(!a.claimed && s.promos >= BONUS, "bonus unavailable");
        let hour = e.ledger().timestamp() / 3600;
        if hour != s.hour {
            s.hour = hour;
            s.used = 0;
        }
        assert!(s.used < 10, "hourly cap");
        s.used += 1;
        s.promos -= BONUS;
        s.circulating += BONUS;
        a.claimed = true;
        a.chips += BONUS;
        save(&e, &s, &player_id, &a);
        Welcome {
            player: player_id,
            value: BONUS,
        }
        .publish(&e);
    }
    pub fn buy(e: Env, player_id: Address, bay: i128) {
        player_id.require_auth();
        assert!(bay > 0 && bay <= CAP);
        let mut s = state(&e);
        let mut a = player(&e, &player_id);
        token_client(&e, &s).transfer(&player_id, &e.current_contract_address(), &(bay * RATE));
        a.chips += bay;
        s.circulating += bay;
        save(&e, &s, &player_id, &a);
        Buy {
            player: player_id,
            value: bay,
        }
        .publish(&e);
    }
    pub fn redeem(e: Env, player_id: Address, bay: i128) {
        player_id.require_auth();
        let mut s = state(&e);
        let mut a = player(&e, &player_id);
        assert!(bay > 0 && bay <= a.chips);
        a.chips -= bay;
        s.circulating -= bay;
        token_client(&e, &s).transfer(&e.current_contract_address(), &player_id, &(bay * RATE));
        save(&e, &s, &player_id, &a);
        Redeem {
            player: player_id,
            value: bay,
        }
        .publish(&e);
    }
    pub fn authorize_play(e: Env, player_id: Address, session_key: Address, limit: i128) {
        player_id.require_auth();
        assert!(limit > 0 && limit <= 10_000, "invalid session limit");
        let s = state(&e);
        // Never delegate gameplay to the owner's full-authority wallet,
        // the operator or either contract participating in settlement.
        assert!(
            session_key != player_id
                && session_key != s.operator
                && session_key != s.xlm
                && session_key != e.current_contract_address(),
            "invalid session key"
        );
        e.storage().persistent().set(
            &Key::Pass(player_id),
            &Session {
                signer: session_key,
                budget: limit,
                remaining: 20,
                expires: e.ledger().timestamp() + 1800,
            },
        );
    }
    pub fn revoke(e: Env, player_id: Address) {
        player_id.require_auth();
        e.storage().persistent().remove(&Key::Pass(player_id));
    }
    pub fn session(e: Env, player_id: Address) -> Option<Session> {
        e.storage().persistent().get(&Key::Pass(player_id))
    }
    pub fn wager(e: Env, player_id: Address, game: u32, stake: i128) -> u64 {
        let mut s = state(&e);
        let mut a = player(&e, &player_id);
        assert!(game < MAX.len() as u32, "invalid game");
        let mut pass = Self::session(e.clone(), player_id.clone()).expect("session required");
        let now = e.ledger().timestamp();
        pass.signer.require_auth();
        s.operator.require_auth();
        assert!(
            pass.expires > now
                && pass.remaining > 0
                && stake > 0
                && stake <= pass.budget
                && stake <= a.chips
        );
        let maximum = stake * MAX[game as usize];
        pass.budget -= stake;
        pass.remaining -= 1;
        e.storage()
            .persistent()
            .set(&Key::Pass(player_id.clone()), &pass);
        a.chips -= stake;
        s.circulating -= stake;
        s.locked += maximum;
        s.next += 1;
        save(&e, &s, &player_id, &a);
        let b = Bet {
            player: player_id,
            game,
            stake,
            maximum,
            deadline: now + 900,
        };
        e.storage().persistent().set(&Key::Bet(s.next), &b);
        Wager {
            id: s.next,
            value: b,
        }
        .publish(&e);
        s.next
    }
    pub fn pending(e: Env, id: u64) -> Option<Bet> {
        e.storage().persistent().get(&Key::Bet(id))
    }
    pub fn settle(e: Env, id: u64, payout: i128) {
        let s = state(&e);
        s.operator.require_auth();
        let b = Self::pending(e.clone(), id).expect("unknown or closed wager");
        assert!(e.ledger().timestamp() < b.deadline);
        finish(&e, s, id, b, payout);
    }
    pub fn refund(e: Env, id: u64) {
        let b = Self::pending(e.clone(), id).expect("unknown or closed wager");
        assert!(e.ledger().timestamp() >= b.deadline);
        let stake = b.stake;
        finish(&e, state(&e), id, b, stake);
    }
}

#[cfg(test)]
mod test {
    use super::*;
    use soroban_sdk::testutils::{Address as _, Ledger};
    fn setup(backing: i128) -> (Env, Address, Address, Address) {
        let e = Env::default();
        e.ledger().with_mut(|l| l.network_id = NETWORK);
        e.mock_all_auths();
        let admin = Address::generate(&e);
        let reserve = e
            .register_stellar_asset_contract_v2(admin.clone())
            .address();
        let contract = e.register(Vault, (admin, reserve.clone()));
        let wallet = Address::generate(&e);
        token::StellarAssetClient::new(&e, &reserve).mint(&contract, &(backing * RATE));
        (e, contract, reserve, wallet)
    }
    #[test]
    fn atomic_round_trip() {
        let (e, v, x, p) = setup(9_500_000);
        let c = VaultClient::new(&e, &v);
        let t = token::TokenClient::new(&e, &x);
        c.claim(&p);
        assert!(c.try_claim(&p).is_err());
        assert_eq!(c.treasury().free_bay, 7_500_000);
        assert!(c.try_buy(&p, &1).is_err());
        c.redeem(&p, &10_000);
        assert_eq!(t.balance(&p), 100_000_000);
        assert_eq!(c.balance(&p), 0);
        c.buy(&p, &1234);
        assert_eq!(c.balance(&p), 1234);
        assert_eq!(t.balance(&p), 87_660_000);
        assert!(c.try_redeem(&p, &1235).is_err());
        assert!(c.try_redeem(&p, &-1).is_err());
        assert_eq!(c.treasury().free_bay, 7_500_000);
    }
    #[test]
    fn wager_accounting() {
        let (e, v, _, p) = setup(9_500_000);
        let c = VaultClient::new(&e, &v);
        c.claim(&p);
        c.authorize_play(&p, &Address::generate(&e), &700);
        for game in 0..7u32 {
            let id = c.wager(&p, &game, &100);
            let max = 100 * MAX[game as usize];
            assert_eq!(c.treasury().liabilities, max);
            assert!(c.try_settle(&id, &(max + 1)).is_err());
            c.settle(&id, &max);
            assert!(c.try_settle(&id, &max).is_err());
            assert_eq!(c.treasury().liabilities, 0);
        }
        assert!(c.try_wager(&p, &1, &1).is_err());
        assert_eq!(c.balance(&p), 10_000 - 700 + 100 * MAX.iter().sum::<i128>());
    }
    #[test]
    fn insufficient_bankroll_and_timeout() {
        let (e, v, _, p) = setup(2_000_100);
        let c = VaultClient::new(&e, &v);
        c.claim(&p);
        c.authorize_play(&p, &Address::generate(&e), &100);
        assert!(c.try_wager(&p, &1, &2).is_err());
        assert_eq!(c.session(&p).unwrap().remaining, 20);
        let id = c.wager(&p, &2, &100);
        assert!(c.try_refund(&id).is_err());
        e.ledger().with_mut(|l| l.timestamp += 900);
        assert!(c.try_settle(&id, &0).is_err());
        c.refund(&id);
        assert_eq!(c.balance(&p), 10_000);
        assert!(c.try_refund(&id).is_err());
    }
    #[test]
    fn revocation_expiry_and_auth() {
        let (e, v, _, p) = setup(3_000_000);
        let c = VaultClient::new(&e, &v);
        let key = Address::generate(&e);
        c.claim(&p);
        c.authorize_play(&p, &key, &100);
        c.revoke(&p);
        assert!(c.try_wager(&p, &1, &1).is_err());
        c.authorize_play(&p, &key, &100);
        e.ledger().with_mut(|l| l.timestamp += 1800);
        assert!(c.try_wager(&p, &1, &1).is_err());
        c.authorize_play(&p, &key, &100);
        let id = c.wager(&p, &1, &1);
        e.set_auths(&[]);
        assert!(c.try_wager(&p, &1, &1).is_err());
        assert!(c.try_settle(&id, &0).is_err());
        assert!(c.try_redeem(&p, &1).is_err());
    }
    #[test]
    fn reject_unsafe_session_keys_without_replacing_existing_permission() {
        let (e, v, x, p) = setup(2_000_000);
        let c = VaultClient::new(&e, &v);
        let k = Address::generate(&e);
        let operator = e.as_contract(&v, || state(&e).operator);
        c.authorize_play(&p, &k, &100);
        for bad in [p.clone(), v.clone(), x, operator] {
            assert!(c.try_authorize_play(&p, &bad, &500).is_err());
            let current = c.session(&p).unwrap();
            assert_eq!(current.signer, k);
            assert_eq!(current.budget, 100);
        }
    }
    #[test]
    fn purchase_above_inventory_cap_rolls_back_native_transfer() {
        let (e, v, x, p) = setup(9_500_000);
        let c = VaultClient::new(&e, &v);
        let t = token::TokenClient::new(&e, &x);
        token::StellarAssetClient::new(&e, &x).mint(&p, &(CAP * RATE));
        // The promotional allocation already reserves two million BAY.
        assert!(c.try_buy(&p, &(CAP - 2_000_000 + 1)).is_err());
        assert_eq!(t.balance(&p), CAP * RATE);
        assert_eq!(t.balance(&v), 9_500_000 * RATE);
        assert_eq!(c.balance(&p), 0);
        c.buy(&p, &(CAP - 2_000_000));
        assert_eq!(c.treasury().free_bay, 0);
    }
    #[test]
    fn hourly_claim_cap() {
        let (e, v, _, p) = setup(2_000_000);
        let c = VaultClient::new(&e, &v);
        for _ in 0..10 {
            c.claim(&Address::generate(&e));
        }
        assert!(c.try_claim(&p).is_err());
        e.ledger().with_mut(|l| l.timestamp += 3600);
        c.claim(&p);
        assert_eq!(c.treasury().bonus_left, 1_890_000);
    }
    #[test]
    #[should_panic(expected = "testnet only")]
    fn wrong_network() {
        let e = Env::default();
        e.register(Vault, (Address::generate(&e), Address::generate(&e)));
    }

    #[test]
    fn partial_promo_funding_never_releases_unbacked_chips() {
        let (e, v, x, p) = setup(1_999_999);
        let c = VaultClient::new(&e, &v);
        assert_eq!(c.treasury().free_bay, -1);
        assert!(c.try_claim(&p).is_err());
        assert!(!c.claimed(&p));
        token::StellarAssetClient::new(&e, &x).mint(&v, &RATE);
        c.claim(&p);
        assert_eq!(c.treasury().free_bay, 0);
        assert_eq!(c.treasury().inventory, CAP - BONUS);
    }

    #[test]
    fn budget_does_not_reset_with_wins_and_session_stops_after_twenty() {
        let (e, v, _, p) = setup(3_000_000);
        let c = VaultClient::new(&e, &v);
        c.claim(&p);
        let k = Address::generate(&e);
        assert!(c.try_authorize_play(&p, &k, &10_001).is_err());
        c.authorize_play(&p, &k, &100);
        assert!(c.try_wager(&p, &7, &1).is_err());
        assert!(c.try_wager(&p, &0, &0).is_err());
        for _ in 0..20 {
            let id = c.wager(&p, &0, &1);
            c.settle(&id, &5);
        }
        assert_eq!(c.balance(&p), 10_080);
        assert_eq!(c.session(&p).unwrap().budget, 80);
        assert!(c.try_wager(&p, &0, &1).is_err());
    }
}

#[cfg(test)]
mod replay;
