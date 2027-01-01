use super::*;
use soroban_sdk::{symbol_short, Bytes, Symbol};

#[contracttype]
#[derive(Clone)]
pub struct Config {
    pub bay: Address,
    pub xlm: Address,
    pub market: Symbol,
    pub oracles: Vec<BytesN<32>>,
}

pub type Votes = Vec<(u32, BytesN<64>)>;
pub type Signed = (Bar, Votes);

#[contractimpl]
impl Arena {
    pub fn __constructor(
        e: Env,
        bay: Address,
        xlm: Address,
        market: Symbol,
        oracles: Vec<BytesN<32>>,
    ) {
        assert!(
            market == symbol_short!("XLM") || market == symbol_short!("BTC"),
            "market"
        );
        assert!(oracles.len() == 3, "need three operators");
        let a = oracles.get(0).unwrap();
        let b = oracles.get(1).unwrap();
        let c = oracles.get(2).unwrap();
        assert!(a != b && b != c && a != c, "duplicate operator");
        e.storage().instance().set(
            &Key::Config,
            &Config {
                bay,
                xlm,
                market,
                oracles,
            },
        );
    }

    // Public readback lets each operator check the key order and vault before signing.
    pub fn committee(e: Env) -> Config {
        config(&e)
    }
}

pub fn verify(e: &Env, c: &Config, msg: &Bytes, votes: Votes) {
    // A relay with all three signatures submits any two in committee order.
    // Verify both votes over the exact same contract, minute, open, high, low and close.
    assert!(votes.len() == 2, "need two votes");
    let (i, first) = votes.get(0).unwrap();
    let (j, second) = votes.get(1).unwrap();
    assert!(i < j && j < 3, "invalid operator pair");
    e.crypto()
        .ed25519_verify(&c.oracles.get(i).unwrap(), msg, &first);
    e.crypto()
        .ed25519_verify(&c.oracles.get(j).unwrap(), msg, &second);
}
