// Run through check.sh. Calls the optimized module with the built-in native
// Stellar Asset Contract. No network connections, issuer or private keys.
use bay_vault::VaultClient;
use soroban_sdk::{
    testutils::{Address as _, Ledger},
    token, xdr, Address, Bytes, Env, String, TryFromVal,
};
use std::rc::Rc;

fn setup() -> (Env, Address, Address, Address) {
    let e = Env::default();
    let passphrase = Bytes::from_slice(&e, b"Test SDF Network ; September 2015");
    let network = e.crypto().sha256(&passphrase).to_array();
    e.ledger().with_mut(|l| l.network_id = network);
    e.mock_all_auths();
    e.cost_estimate().budget().reset_unlimited();
    let native = e
        .deployer()
        .with_stellar_asset(Bytes::from_slice(&e, &[0; 4]))
        .deploy();
    // Seed one synthetic classic account in this isolated test ledger.
    let account_id = xdr::AccountId(xdr::PublicKey::PublicKeyTypeEd25519(xdr::Uint256([42; 32])));
    let key = Rc::new(xdr::LedgerKey::Account(xdr::LedgerKeyAccount {
        account_id: account_id.clone(),
    }));
    let value = Rc::new(xdr::LedgerEntry {
        data: xdr::LedgerEntryData::Account(xdr::AccountEntry {
            account_id: account_id.clone(),
            balance: 100_000_000_000,
            seq_num: xdr::SequenceNumber(0),
            num_sub_entries: 0,
            inflation_dest: None,
            flags: 0,
            home_domain: Default::default(),
            thresholds: xdr::Thresholds([1; 4]),
            signers: xdr::VecM::default(),
            ext: xdr::AccountEntryExt::V0,
        }),
        last_modified_ledger_seq: 0,
        ext: xdr::LedgerEntryExt::V0,
    });
    e.host().add_ledger_entry(&key, &value, None).unwrap();
    let donor = Address::try_from_val(&e, &xdr::ScAddress::Account(account_id)).unwrap();
    let code = std::fs::read("target/wasm32v1-none/release/bay_vault.wasm").unwrap();
    let id = e.register(code.as_slice(), (Address::generate(&e), native.clone()));
    token::TokenClient::new(&e, &native).transfer(&donor, &id, &95_000_000_000);
    let player = Address::generate(&e);
    (e, id, native, player)
}

#[test]
#[ignore = "requires a wasm32v1-none release artifact"]
fn release_module_uses_native_sac() {
    let (e, id, native, player) = setup();
    let c = VaultClient::new(&e, &id);
    let t = token::TokenClient::new(&e, &native);
    assert_eq!(c.name(), String::from_str(&e, "Orbit Royale Chip"));
    assert_eq!(c.symbol(), String::from_str(&e, "BAY"));
    assert_eq!(c.balance(&player), 0);
    assert_eq!(c.treasury().reserve_stroops, 95_000_000_000);
    c.claim(&player);
    c.redeem(&player, &10_000);
    assert_eq!(t.balance(&player), 100_000_000);
    c.buy(&player, &1_000);
    assert_eq!(t.balance(&player), 90_000_000);
    c.authorize_play(&player, &Address::generate(&e), &100);
    let bet = c.wager(&player, &0, &100);
    c.settle(&bet, &200);
    assert_eq!(c.balance(&player), 1_100);
    c.redeem(&player, &1_100);
    assert_eq!(t.balance(&player), 101_000_000);
    assert_eq!(c.treasury().reserve_stroops, 94_899_000_000);
    assert_eq!(c.treasury().liabilities, 0);
    assert_eq!(c.treasury().circulating, 0);
}
