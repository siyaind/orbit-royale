use soroban_sdk::{
    crypto::bn254::{Bn254Fr as Fr, Bn254G1Affine as G1, Bn254G2Affine as G2},
    vec, Address, BytesN, Env, U256,
};

// Groth16 over BN254. VK layout is alpha, beta, gamma, delta, IC[0..4].
// Keys are compiled into the contract. The caller cannot substitute a VK.
const VK: &[u8; 704] = include_bytes!("ride.vk");
pub fn context(e: &Env, player: &Address, id: u64) -> BytesN<32> {
    let mut bytes = player.to_string().to_bytes();
    bytes.extend_from_array(&id.to_be_bytes());
    let mut out = e.crypto().sha256(&bytes).to_array();
    out[0] = 0; // a 248-bit integer, always canonical
    BytesN::from_array(e, &out)
}
pub fn check(
    e: &Env,
    player: &Address,
    id: u64,
    commit: &BytesN<32>,
    pace: u32,
    proof: &BytesN<256>,
) -> bool {
    let g1 = |b: &[u8]| G1::from_bytes(BytesN::from_array(e, b.try_into().unwrap()));
    let g2 = |b: &[u8]| G2::from_bytes(BytesN::from_array(e, b.try_into().unwrap()));
    let p = proof.to_array();
    let curve = e.crypto().bn254();
    let mut acc = g1(&VK[448..512]);
    let scalars = [
        Fr::from_bytes(commit.clone()),
        Fr::from_u256(U256::from_u32(e, pace)),
        Fr::from_bytes(context(e, player, id)),
    ];
    for (i, s) in scalars.iter().enumerate() {
        let pos = 512 + i * 64;
        acc = curve.g1_add(&acc, &curve.g1_mul(&g1(&VK[pos..pos + 64]), s));
    }
    curve.pairing_check(
        vec![e, -g1(&p[..64]), g1(&VK[..64]), acc, g1(&p[192..])],
        vec![
            e,
            g2(&p[64..192]),
            g2(&VK[64..192]),
            g2(&VK[192..320]),
            g2(&VK[320..448]),
        ],
    )
}
