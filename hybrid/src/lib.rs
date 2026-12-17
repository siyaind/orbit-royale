#![no_std]
use soroban_sdk::{contract, contractclient, contractimpl, contracttype, Address, BytesN, Env};

// The immutable BAY vault already reserves a 60x aggregate liability for
// bucket 1. A hybrid stack uses that bucket once for the whole session.
#[contractclient(name = "VaultClient")]
pub trait Vault {
    fn wager(e: Env, player: Address, game: u32, stake: i128) -> u64;
    fn settle(e: Env, id: u64, payout: i128);
}
#[contracttype]
#[derive(Clone)]
pub struct Record {
    pub player: Address,
    pub stack: i128,
    pub root: BytesN<32>,
    pub client: BytesN<32>,
    pub deadline: u64,
    pub payout: Option<i128>,
    pub digest: Option<BytesN<32>>,
}
#[contracttype]
enum Key {
    Config,
    Entry(u64),
}

#[contract]
pub struct Hybrid;
fn config(e: &Env) -> (Address, Address) {
    e.storage().instance().get(&Key::Config).unwrap()
}
#[contractimpl]
impl Hybrid {
    pub fn __constructor(e: Env, vault: Address, operator: Address) {
        e.storage().instance().set(&Key::Config, &(vault, operator));
    }
    pub fn open(
        e: Env,
        player: Address,
        signer: Address,
        stack: i128,
        root: BytesN<32>,
        client: BytesN<32>,
    ) -> u64 {
        let (vault, operator) = config(&e);
        assert!(stack >= 10 && stack <= 5000 && signer != operator);
        // Both signatures bind the commitments and exact nested vault call.
        operator.require_auth();
        signer.require_auth();
        let id = VaultClient::new(&e, &vault).wager(&player, &1, &stack);
        let entry = Record {
            player,
            stack,
            root,
            client,
            deadline: e.ledger().timestamp() + 900,
            payout: None,
            digest: None,
        };
        e.storage().persistent().set(&Key::Entry(id), &entry);
        id
    }
    pub fn close(e: Env, id: u64, payout: i128, digest: BytesN<32>) {
        let (vault, operator) = config(&e);
        operator.require_auth();
        let mut entry = Self::record(e.clone(), id).unwrap();
        assert!(entry.payout.is_none() && payout >= 0 && payout <= entry.stack * 60);
        VaultClient::new(&e, &vault).settle(&id, &payout);
        entry.payout = Some(payout);
        entry.digest = Some(digest);
        e.storage().persistent().set(&Key::Entry(id), &entry);
    }
    pub fn record(e: Env, id: u64) -> Option<Record> {
        e.storage().persistent().get(&Key::Entry(id))
    }
}
