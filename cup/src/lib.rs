#![no_std]
use soroban_sdk::{
    contract, contractclient, contractevent, contractimpl, contracttype, token, Address, BytesN,
    Env, Vec,
};
mod verify;

const PRIZE: i128 = 1_000_000; // 0.1 test XLM
const JOIN: u64 = 300;
const SHOW: u64 = 150;

#[contracttype]
#[derive(Clone)]
pub struct Session {
    pub signer: Address,
    pub budget: i128,
    pub remaining: u32,
    pub expires: u64,
}
#[contractclient(name = "VaultClient")]
pub trait Vault {
    fn session(e: Env, player_id: Address) -> Option<Session>;
}

#[contracttype]
#[derive(Clone)]
pub struct Rider {
    pub player: Address,
    pub lock: BytesN<32>,
    pub pace: u32,
    pub points: u32,
    pub paid: i128,
}
#[contracttype]
#[derive(Clone)]
pub struct Race {
    pub id: u64,
    pub seats: u32,
    pub listed: bool,
    pub riders: Vec<Rider>,
    pub due: u64,
    pub stage: u32,
    pub end: u64,
}
#[contracttype]
#[derive(Clone)]
pub struct Board {
    pub pool: i128,
    pub locked: i128,
    pub races: u32,
    pub awarded: i128,
    pub prize: i128,
}
#[contracttype]
enum Key {
    Config,
    Room(u64),
    Waiting(u32),
    Seat(Address),
    Stats,
}
#[contractevent]
pub struct CupResult {
    #[topic]
    pub id: u64,
    pub stage: u32,
    pub paid: i128,
}
#[contractevent]
pub struct Entered {
    #[topic]
    pub id: u64,
    pub player: Address,
    pub seats: u32,
}
#[contract]
pub struct Cup;
fn config(e: &Env) -> (Address, Address) {
    e.storage().instance().get(&Key::Config).unwrap()
}
fn save(e: &Env, r: &Race) {
    e.storage().persistent().set(&Key::Room(r.id), r)
}
fn totals(e: &Env) -> (i128, u32, i128) {
    e.storage().instance().get(&Key::Stats).unwrap_or((0, 0, 0))
}
fn clear_listing(e: &Env, r: &Race) {
    if r.listed && Cup::waiting(e.clone(), r.seats) == r.id {
        e.storage().persistent().remove(&Key::Waiting(r.seats))
    }
}
// Two points per opponent beaten in a sector, one per draw. A non-revealer
// is disqualified. Every tied champion receives the same integer payout.
fn finish(e: &Env, r: &mut Race) {
    let mut best = 0;
    let mut count = 0;
    for i in 0..r.riders.len() {
        let mut a = r.riders.get(i).unwrap();
        if a.pace == 0 {
            continue;
        }
        for b in r.riders.iter() {
            if b.player == a.player || b.pace == 0 {
                continue;
            }
            for shift in [0, 7, 14] {
                let x = (a.pace >> shift) & 127;
                let y = (b.pace >> shift) & 127;
                a.points += if x > y {
                    2
                } else if x == y {
                    1
                } else {
                    0
                };
            }
        }
        if a.points > best {
            best = a.points;
            count = 0;
        }
        if a.points == best {
            count += 1
        }
        r.riders.set(i, a);
    }
    let mut paid = 0;
    let asset = token::Client::new(e, &config(e).1);
    for i in 0..r.riders.len() {
        let mut a = r.riders.get(i).unwrap();
        if a.pace != 0 && a.points == best {
            a.paid = PRIZE / count;
            asset.transfer(&e.current_contract_address(), &a.player, &a.paid);
            paid += a.paid;
            r.riders.set(i, a.clone());
        }
        e.storage().persistent().remove(&Key::Seat(a.player));
    }
    clear_listing(e, r);
    r.stage = if paid > 0 { 2 } else { 3 };
    r.end = e.ledger().timestamp();
    let (locked, races, total) = totals(e);
    e.storage().instance().set(
        &Key::Stats,
        &(locked - PRIZE, races + u32::from(paid > 0), total + paid),
    );
    CupResult {
        id: r.id,
        stage: r.stage,
        paid,
    }
    .publish(e);
    save(e, r)
}
#[contractimpl]
impl Cup {
    pub fn __constructor(e: Env, vault: Address, asset: Address) {
        e.storage().instance().set(&Key::Config, &(vault, asset))
    }
    pub fn board(e: Env) -> Board {
        let (locked, races, awarded) = totals(&e);
        let pool = token::Client::new(&e, &config(&e).1).balance(&e.current_contract_address());
        Board {
            pool,
            locked,
            races,
            awarded,
            prize: PRIZE,
        }
    }
    pub fn race(e: Env, id: u64) -> Option<Race> {
        e.storage().persistent().get(&Key::Room(id))
    }
    pub fn waiting(e: Env, seats: u32) -> u64 {
        e.storage()
            .persistent()
            .get(&Key::Waiting(seats))
            .unwrap_or(0)
    }
    pub fn seat(e: Env, player: Address) -> u64 {
        e.storage()
            .persistent()
            .get(&Key::Seat(player))
            .unwrap_or(0)
    }
    pub fn enter(e: Env, id: u64, player: Address, seats: u32, listed: bool, lock: BytesN<32>) {
        assert!(id > 0 && (seats == 2 || seats == 4));
        let now = e.ledger().timestamp();
        let pass = VaultClient::new(&e, &config(&e).0)
            .session(&player)
            .unwrap();
        assert!(pass.expires > now);
        pass.signer.require_auth();
        assert!(Self::seat(e.clone(), player.clone()) == 0);
        let mut r = Self::race(e.clone(), id).unwrap_or_else(|| {
            let b = Self::board(e.clone());
            assert!(b.pool >= b.locked + PRIZE);
            if listed {
                assert!(Self::waiting(e.clone(), seats) == 0);
                e.storage().persistent().set(&Key::Waiting(seats), &id);
            }
            e.storage()
                .instance()
                .set(&Key::Stats, &(b.locked + PRIZE, b.races, b.awarded));
            Race {
                id,
                seats,
                listed,
                riders: Vec::new(&e),
                due: now + JOIN,
                stage: 0,
                end: 0,
            }
        });
        assert!(r.stage == 0 && r.seats == seats && r.listed == listed && now < r.due);
        assert!(!r.riders.iter().any(|x| x.player == player));
        e.storage()
            .persistent()
            .set(&Key::Seat(player.clone()), &id);
        r.riders.push_back(Rider {
            player: player.clone(),
            lock,
            pace: 0,
            points: 0,
            paid: 0,
        });
        if r.riders.len() == seats {
            clear_listing(&e, &r);
            r.stage = 1;
            r.due = now + SHOW;
        }
        save(&e, &r);
        Entered { id, player, seats }.publish(&e)
    }
    pub fn reveal(e: Env, id: u64, player: Address, pace: u32, proof: BytesN<256>) {
        let mut r = Self::race(e.clone(), id).unwrap();
        assert!(r.stage == 1 && e.ledger().timestamp() < r.due && pace > 0);
        let i = r.riders.iter().position(|a| a.player == player).unwrap() as u32;
        let mut a = r.riders.get(i).unwrap();
        assert!(a.pace == 0 && verify::check(&e, &player, id, &a.lock, pace, &proof));
        a.pace = pace;
        r.riders.set(i, a);
        if r.riders.iter().all(|x| x.pace != 0) {
            finish(&e, &mut r)
        } else {
            save(&e, &r)
        }
    }
    pub fn timeout(e: Env, id: u64) {
        let mut r = Self::race(e.clone(), id).unwrap();
        assert!(r.stage < 2 && e.ledger().timestamp() >= r.due);
        finish(&e, &mut r);
    }
}

#[cfg(test)]
mod tests;
