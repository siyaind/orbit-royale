#![no_std]
// Testnet only. All amounts are integral BAY. One common pool per game/start time.
use soroban_sdk::{
    contract, contractclient, contractimpl, contracttype, token::TokenClient, xdr::ToXdr, Address,
    BytesN, Env, Vec,
};
const SCALE: i128 = 10_000;
const TTL: u32 = 1_000_000;
#[contractclient(name = "VaultClient")]
pub trait Vault {
    fn exchange(e: Env, who: Address, amount: i128) -> i128;
}
#[contracttype]
#[derive(Clone)]
pub enum Key {
    Config,
    Round(u32, u64),
    Seat(Address, u32),
}
#[contracttype]
#[derive(Clone)]
pub struct Config {
    pub bay: Address,
    pub xlm: Address,
    pub oracle: BytesN<32>,
}
#[contracttype]
#[derive(Clone)]
pub struct Seat {
    pub who: Address,
    pub side: u32,
    pub leverage: u32,
}
#[contracttype]
#[derive(Clone)]
pub struct Room {
    pub seats: Vec<Seat>,
    pub bars: Vec<Bar>,
    pub winners: u32,
}
// Unix minute boundary in seconds, open, high, low, close in market-specific units (BTC cents or XLM microdollars).
type Bar = (u64, u32, u32, u32, u32);
type Signed = (Bar, BytesN<64>);
#[contract]
pub struct Arena;
fn config(e: &Env) -> Config {
    e.storage().instance().get(&Key::Config).unwrap()
}
fn rules(game: u32) -> (i128, u32) {
    match game {
        7 => (1000, 3),
        8 => (100, 1),
        _ => panic!("game"),
    }
}
fn room(e: &Env, game: u32, start: u64) -> Room {
    e.storage()
        .persistent()
        .get(&Key::Round(game, start))
        .unwrap_or_else(|| Room {
            seats: Vec::new(e),
            bars: Vec::new(e),
            winners: 0,
        })
}
fn save(e: &Env, game: u32, start: u64, r: &Room) {
    let k = Key::Round(game, start);
    e.storage().persistent().set(&k, r);
    e.storage().persistent().extend_ttl(&k, TTL / 2, TTL);
    e.storage().instance().extend_ttl(TTL / 2, TTL);
}
fn check(e: &Env, c: &Config, s: Signed, stamp: u64) -> Bar {
    let (b, sig) = s;
    let (ts, o, h, l, v) = b;
    assert!(
        ts == stamp
            && l > 0
            && l <= o
            && o <= h
            && l <= v
            && v <= h
            && h as u64 * 100 <= l as u64 * 110,
        "bad bar"
    );
    let msg = (e.current_contract_address(), b).to_xdr(e);
    e.crypto().ed25519_verify(&c.oracle, &msg, &sig);
    b
}
fn winners(game: u32, r: &Room) -> u32 {
    let mut live = (1u32 << r.seats.len()) - 1;
    let open = r.bars.first().unwrap().1 as i64;
    for (_, _, high, low, close) in r.bars.iter() {
        let before = live;
        for (i, s) in r.seats.iter().enumerate() {
            let adverse = if s.side == 0 {
                open - low as i64
            } else {
                high as i64 - open
            };
            if adverse * s.leverage as i64 >= open {
                live &= !(1u32 << i)
            }
        }
        if live == 0 {
            return before;
        }
        if live.count_ones() == 1 {
            return live;
        }
        if game == 8 {
            let mut mask = 0;
            for (i, s) in r.seats.iter().enumerate() {
                if close as i64 == open || (close as i64 > open) == (s.side == 0) {
                    mask |= 1u32 << i
                }
            }
            return if mask == 0 { live } else { mask };
        }
    }
    let delta = r.bars.last().unwrap().4 as i64 - open;
    let mut best = i64::MIN;
    let mut mask = 0;
    for (i, s) in r.seats.iter().enumerate() {
        if live & (1u32 << i) == 0 {
            continue;
        }
        let score = delta * s.leverage as i64 * if s.side == 0 { 1 } else { -1 };
        if score > best {
            best = score;
            mask = 0
        }
        if score == best {
            mask |= 1u32 << i
        }
    }
    mask
}
#[contractimpl]
impl Arena {
    pub fn __constructor(e: Env, bay: Address, xlm: Address, oracle: BytesN<32>) {
        e.storage()
            .instance()
            .set(&Key::Config, &Config { bay, xlm, oracle });
    }
    pub fn lobby(e: Env, who: Address, game: u32) -> (u64, u64, bool, Room) {
        rules(game);
        let t = e.ledger().timestamp();
        let open: Option<u64> = e.storage().persistent().get(&Key::Seat(who, game));
        let start = open.unwrap_or(((t + 12) / 60 + 1) * 60);
        (t, start, open.is_some(), room(&e, game, start))
    }
    pub fn join(
        e: Env,
        who: Address,
        game: u32,
        start: u64,
        side: u32,
        leverage: u32,
        recent: Signed,
    ) -> i128 {
        who.require_auth();
        let (stake, _) = rules(game);
        let now = e.ledger().timestamp();
        assert!(
            start % 60 == 0 && now + 5 < start && start <= now + 75,
            "entry closed"
        );
        assert!(
            side <= 1
                && (if game == 7 {
                    matches!(leverage, 500 | 1000 | 2000 | 5000)
                } else {
                    leverage == 1
                }),
            "position"
        );
        let key = Key::Seat(who.clone(), game);
        assert!(!e.storage().persistent().has(&key), "open seat");
        let mut r = room(&e, game, start);
        assert!(
            r.seats.len() < 20 && !r.seats.iter().any(|s| s.who == who),
            "room full"
        );
        let c = config(&e);
        let ts = recent.0 .0;
        assert!(
            ts % 60 == 0 && ts + 60 <= now && now <= ts + 180,
            "stale feed"
        );
        check(&e, &c, recent, ts);
        // Redeem from the existing vault, then move exactly those stroops into match escrow.
        VaultClient::new(&e, &c.bay).exchange(&who, &(-stake));
        TokenClient::new(&e, &c.xlm).transfer(
            &who,
            &e.current_contract_address(),
            &(stake * SCALE),
        );
        r.seats.push_back(Seat {
            who,
            side,
            leverage,
        });
        save(&e, game, start, &r);
        e.storage().persistent().set(&key, &start);
        e.storage().persistent().extend_ttl(&key, TTL / 2, TTL);
        stake
    }
    pub fn collect(e: Env, who: Address, game: u32, start: u64, prices: Vec<Signed>) -> i128 {
        who.require_auth();
        let (stake, n) = rules(game);
        let key = Key::Seat(who.clone(), game);
        let ticket: u64 = e.storage().persistent().get(&key).unwrap();
        assert!(ticket == start);
        let now = e.ledger().timestamp();
        let end = start + 60 * n as u64;
        let mut r = room(&e, game, start);
        let c = config(&e);
        if r.winners == 0 {
            let both = r.seats.iter().any(|s| s.side == 0) && r.seats.iter().any(|s| s.side == 1);
            if now >= end + 900 || (now >= start && (r.seats.len() == 1 || (game == 8 && !both))) {
                r.winners = (1u32 << r.seats.len()) - 1;
            } else {
                assert!(now >= end && prices.len() == n, "need final bars");
                for (i, p) in prices.iter().enumerate() {
                    let bar = check(&e, &c, p, start + 60 * i as u64);
                    if let Some(prev) = r.bars.last() {
                        assert!(
                            (bar.1 as i64 - prev.4 as i64).abs() * 100 <= prev.4 as i64 * 10,
                            "gap"
                        );
                    }
                    r.bars.push_back(bar);
                }
                r.winners = winners(game, &r);
            }
            save(&e, game, start, &r);
        }
        let i = r.seats.iter().position(|s| s.who == who).unwrap();
        let bit = 1u32 << i;
        let pot = stake * r.seats.len() as i128;
        let count = r.winners.count_ones() as i128;
        let rank = (r.winners & (bit - 1)).count_ones() as i128;
        let paid = if r.winners & bit == 0 {
            0
        } else {
            pot / count + if rank < pot % count { 1 } else { 0 }
        };
        e.storage().persistent().remove(&key);
        if paid > 0 {
            TokenClient::new(&e, &c.xlm).transfer(
                &e.current_contract_address(),
                &who,
                &(paid * SCALE),
            );
            VaultClient::new(&e, &c.bay).exchange(&who, &paid);
        }
        paid
    }
}
