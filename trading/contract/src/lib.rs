#![no_std]
// Public Testnet demonstration. BAY are integral, non-transferable ledger credits.
// The built-in PRNG is validator-influenceable. Never deploy for value.
use soroban_sdk::{
    contract, contractimpl, contracttype, symbol_short, token::TokenClient, Address, Env, Vec,
};

const RATE: i128 = 10_000; // stroops per BAY
const ROUND: u64 = 60;
const TTL: u32 = 1_000_000;
#[contracttype]
#[derive(Clone)]
pub enum Key {
    Player(Address),
    Race(u64),
}
#[contracttype]
#[derive(Clone)]
pub struct Player {
    pub balance: i128,
    pub hand: u32,
    pub ticket: u64,
    pub runner: u32,
    pub bet: i128,
}
#[contracttype]
#[derive(Clone)]
pub struct Race {
    pub count: u32,
    pub pool: Vec<i128>,
    pub winner: u32,
}
#[contracttype]
pub struct Receipt {
    pub game: u32,
    pub bet: i128,
    pub pick: u32,
    pub draw: Vec<u32>,
    pub paid: i128,
    pub balance: i128,
}
#[contract]
pub struct Bay;

fn player(e: &Env, who: &Address) -> Player {
    who.require_auth();
    e.storage()
        .persistent()
        .get(&Key::Player(who.clone()))
        .expect("claim first")
}
fn bank(e: &Env) -> Address {
    e.storage().instance().get(&symbol_short!("xlm")).unwrap()
}
fn locked(e: &Env) -> i128 {
    e.storage()
        .instance()
        .get(&symbol_short!("owed"))
        .unwrap_or(0)
}
fn store(e: &Env, who: Address, p: &Player, change: i128) {
    let owed = locked(e) + change;
    assert!(
        p.balance >= 0 && owed >= 0 && owed <= 100_000_000,
        "invalid supply"
    );
    assert!(
        owed * RATE <= TokenClient::new(e, &bank(e)).balance(&e.current_contract_address()),
        "low reserve"
    );
    let key = Key::Player(who);
    e.storage().persistent().set(&key, p);
    e.storage().persistent().extend_ttl(&key, TTL / 2, TTL);
    e.storage().instance().set(&symbol_short!("owed"), &owed);
    e.storage().instance().extend_ttl(TTL / 2, TTL);
}
fn race(e: &Env, id: u64) -> Race {
    e.storage()
        .persistent()
        .get(&Key::Race(id))
        .unwrap_or_else(|| Race {
            count: 0,
            pool: soroban_sdk::vec![e, 0i128, 0, 0, 0],
            winner: 4,
        })
}
fn save_race(e: &Env, id: u64, r: &Race) {
    let key = Key::Race(id);
    e.storage().persistent().set(&key, r);
    e.storage().persistent().extend_ttl(&key, TTL / 2, TTL);
}
fn roll(e: &Env, n: u64) -> u32 {
    let n: u64 = e.prng().gen_range(0..n);
    n as u32
}
fn stake(p: &Player, n: i128) {
    assert!((10..=500).contains(&n) && p.balance >= n, "stake")
}
fn finish(e: &Env, who: Address, mut p: Player, r: Receipt, credit: i128, change: i128) -> Receipt {
    p.balance += credit;
    store(e, who, &p, change);
    Receipt {
        balance: p.balance,
        ..r
    }
}
#[contractimpl]
impl Bay {
    pub fn __constructor(e: Env, xlm: Address) {
        e.storage().instance().set(&symbol_short!("xlm"), &xlm);
    }
    pub fn status(e: Env, who: Address) -> (Option<Player>, i128, i128, i128, u64, Race, u64) {
        let time = e.ledger().timestamp();
        let info: Option<Player> = e.storage().persistent().get(&Key::Player(who.clone()));
        let id = info
            .as_ref()
            .map(|v| v.ticket)
            .filter(|v| *v > 0)
            .unwrap_or(time / ROUND);
        let x = TokenClient::new(&e, &bank(&e));
        (
            info,
            x.balance(&who),
            x.balance(&e.current_contract_address()),
            locked(&e),
            id,
            race(&e, id),
            time,
        )
    }
    pub fn claim(e: Env, who: Address) -> i128 {
        who.require_auth();
        assert!(
            !e.storage().persistent().has(&Key::Player(who.clone())),
            "already claimed"
        );
        let p = Player {
            balance: 10000,
            hand: 0,
            ticket: 0,
            runner: 0,
            bet: 0,
        };
        store(&e, who, &p, p.balance);
        p.balance
    }
    // Positive amount buys BAY, negative redeems. State and transfer roll back together.
    pub fn exchange(e: Env, who: Address, amount: i128) -> i128 {
        let mut p = player(&e, &who);
        assert!(amount != 0 && amount >= -p.balance && amount <= 1_000_000);
        let vault = e.current_contract_address();
        let x = TokenClient::new(&e, &bank(&e));
        if amount > 0 {
            x.transfer(&who, &vault, &(amount * RATE))
        } else {
            x.transfer(&vault, &who, &(-amount * RATE))
        }
        p.balance += amount;
        store(&e, who, &p, amount);
        p.balance
    }
    pub fn play(e: Env, who: Address, game: u32, pick: u32, bet: i128) -> Receipt {
        let p = player(&e, &who);
        stake(&p, bet);
        assert!(pick <= 1);
        // Require the maximum possible payout before drawing.
        let extra = if game == 2 { 5 * bet } else { bet };
        assert!(
            (locked(&e) + extra) * RATE
                <= TokenClient::new(&e, &bank(&e)).balance(&e.current_contract_address())
        );
        assert!(locked(&e) + extra <= 100_000_000);
        let mut draw = Vec::new(&e);
        let mult: i128 = match game {
            2 => {
                let a = roll(&e, 4);
                let b = roll(&e, 4);
                let c = roll(&e, 4);
                draw.push_back(a);
                draw.push_back(b);
                draw.push_back(c);
                if a == b && b == c {
                    6
                } else if a == b || b == c || a == c {
                    1
                } else {
                    0
                }
            }
            3 => {
                let n = roll(&e, 37);
                draw.push_back(n);
                if n > 0 && ((n > 18) as u32) == pick {
                    2
                } else {
                    0
                }
            }
            4 => {
                let n = roll(&e, 10) + 1;
                draw.push_back(n);
                if ((n > 5) as u32) == pick {
                    2
                } else {
                    0
                }
            }
            5 => {
                let a = roll(&e, 6) + 1;
                let b = roll(&e, 6) + 1;
                draw.push_back(a);
                draw.push_back(b);
                if a + b == 7 {
                    1
                } else if ((a + b > 7) as u32) == pick {
                    2
                } else {
                    0
                }
            }
            6 => {
                let a = roll(&e, 10);
                let b = roll(&e, 10);
                draw.push_back(a);
                draw.push_back(b);
                if a == b {
                    1
                } else if ((a < b) as u32) == pick {
                    2
                } else {
                    0
                }
            }
            _ => panic!("unknown table"),
        };
        let paid = bet * mult;
        finish(
            &e,
            who,
            p,
            Receipt {
                game,
                bet,
                pick,
                draw,
                paid,
                balance: 0,
            },
            paid - bet,
            paid - bet,
        )
    }
    // Heads-up house variant. No hidden secrets are stored on the public ledger.
    pub fn deal(e: Env, who: Address) -> u32 {
        let mut p = player(&e, &who);
        assert!(p.hand == 0 && p.balance >= 100);
        p.balance -= 100;
        p.hand = roll(&e, 3) + 1;
        store(&e, who, &p, 100);
        p.hand
    }
    pub fn showdown(e: Env, who: Address, raise: bool) -> Receipt {
        let mut p = player(&e, &who);
        let a = p.hand;
        assert!(a > 0);
        let b = (a + roll(&e, 2)) % 3 + 1;
        let fold = raise && (b == 1 || (b == 2 && roll(&e, 2) == 0));
        let bet = if raise && !fold { 100 } else { 50 };
        let paid = if fold || a > b { bet * 2 } else { 0 };
        let credit = 100 + paid - bet;
        p.hand = 0;
        finish(
            &e,
            who,
            p,
            Receipt {
                game: 1,
                bet,
                pick: raise as u32,
                draw: soroban_sdk::vec![&e, a, b, fold as u32],
                paid,
                balance: 0,
            },
            credit,
            credit - 200,
        )
    }
    pub fn enter(e: Env, who: Address, id: u64, pick: u32, bet: i128) -> u64 {
        let mut p = player(&e, &who);
        stake(&p, bet);
        assert!(p.ticket == 0 && pick < 4 && id == e.ledger().timestamp() / ROUND && id > 0);
        let mut r = race(&e, id);
        assert!(r.count < 20);
        r.count += 1;
        r.pool.set(pick, r.pool.get(pick).unwrap() + bet);
        save_race(&e, id, &r);
        p.ticket = id;
        p.bet = bet;
        p.runner = pick;
        p.balance -= bet;
        store(&e, who, &p, 7 * bet);
        (id + 1) * ROUND
    }
    pub fn settle(e: Env, who: Address) -> Receipt {
        let mut p = player(&e, &who);
        let id = p.ticket;
        assert!(id > 0 && e.ledger().timestamp() >= (id + 1) * ROUND);
        let mut r = race(&e, id);
        assert!(r.count > 0);
        if r.winner == 4 {
            let n = roll(&e, 16);
            r.winner = if n < 6 {
                0
            } else if n < 11 {
                1
            } else if n < 14 {
                2
            } else {
                3
            };
        }
        save_race(&e, id, &r);
        let pool = r.pool.get(r.winner).unwrap();
        let sum: i128 = r.pool.iter().sum();
        let mult = if pool * 8 <= sum {
            8
        } else if pool * 6 <= sum {
            6
        } else if pool * 4 <= sum {
            4
        } else {
            2
        };
        let bet = p.bet;
        let pick = p.runner;
        let paid = if pick == r.winner { mult * bet } else { 0 };
        p.ticket = 0;
        p.bet = 0;
        p.runner = 0;
        finish(
            &e,
            who,
            p,
            Receipt {
                game: 0,
                bet,
                pick,
                draw: soroban_sdk::vec![&e, r.winner, pool as u32, sum as u32],
                paid,
                balance: 0,
            },
            paid,
            paid - 8 * bet,
        )
    }
}
