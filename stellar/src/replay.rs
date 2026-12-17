// Local audit. Recreate an individual wallet's cash flows under the actual
// vault rules in a fresh Soroban test host. No signing key or RPC is used.
extern crate std;
use super::*;
use soroban_sdk::testutils::{Address as _, Ledger};
use std::{env, vec::Vec};
#[test]
fn cashier_trace() {
    let trace = env::var("BAY_TRACE").unwrap_or_else(|_| {
        std::string::String::from("claim;redeem 1000;buy 1000;bet 1 10 20;end 10010 0")
    });
    let e = Env::default();
    e.cost_estimate().budget().reset_unlimited();
    e.ledger().with_mut(|l| l.network_id = NETWORK);
    e.mock_all_auths();
    let admin = Address::generate(&e);
    let sac = e
        .register_stellar_asset_contract_v2(admin.clone())
        .address();
    let contract = e.register(Vault, (admin, sac.clone()));
    let player = Address::generate(&e);
    let mint = token::StellarAssetClient::new(&e, &sac);
    mint.mint(&contract, &(9_500_000 * RATE));
    let c = VaultClient::new(&e, &contract);
    let mut done = false;
    for row in trace.split(';') {
        assert!(!done);
        let parts: Vec<_> = row.split_whitespace().collect();
        let n = |i: usize| parts[i].parse::<i128>().unwrap();
        match parts[0] {
            "claim" => c.claim(&player),
            "faucet" => mint.mint(&player, &(10_000_000 * RATE)),
            "redeem" => c.redeem(&player, &n(1)),
            "buy" => c.buy(&player, &n(1)),
            "bet" => {
                c.authorize_play(&player, &Address::generate(&e), &n(2));
                let id = c.wager(&player, &parts[1].parse::<u32>().unwrap(), &n(2));
                c.settle(&id, &n(3));
            }
            "end" => {
                assert_eq!(c.balance(&player), n(1));
                assert_eq!(
                    token::TokenClient::new(&e, &sac).balance(&player),
                    n(2) * RATE
                );
                assert_eq!(c.treasury().liabilities, 0);
                assert!(c.treasury().free_bay >= 0);
                done = true;
            }
            _ => panic!(),
        }
    }
    assert!(done);
}
