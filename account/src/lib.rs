#![no_std]
use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
use soroban_sdk::{
    auth::{Context, CustomAccountInterface},
    contract, contractimpl,
    crypto::Hash,
    Address, Bytes, BytesN, Env, Error, Vec,
};

#[contract]
pub struct OrbitPasskey;

#[contractimpl]
impl OrbitPasskey {
    pub fn __constructor(
        env: Env,
        key: BytesN<65>,
        rp: BytesN<32>,
        origin: Bytes,
        vault: Address,
        native: Address,
    ) {
        assert!(key.get(0) == Some(4) && origin.len() < 256);
        let storage = env.storage().instance();
        storage.set(&0u32, &key);
        storage.set(&1u32, &rp);
        storage.set(&2u32, &origin);
        storage.set(&3u32, &vault);
        storage.set(&4u32, &native);
    }
    pub fn public_key(env: Env) -> BytesN<65> {
        env.storage().instance().get(&0u32).unwrap()
    }
}

#[contractimpl]
impl CustomAccountInterface for OrbitPasskey {
    type Signature = (Bytes, Bytes, BytesN<64>);
    type Error = Error;
    fn __check_auth(
        env: Env,
        signature_payload: Hash<32>,
        signatures: Self::Signature,
        auth_contexts: Vec<Context>,
    ) -> Result<(), Error> {
        let storage = env.storage().instance();
        let rp: BytesN<32> = storage.get(&1u32).unwrap();
        let origin: Bytes = storage.get(&2u32).unwrap();
        let vault: Address = storage.get(&3u32).unwrap();
        let native: Address = storage.get(&4u32).unwrap();
        assert!(!auth_contexts.is_empty());
        for ctx in auth_contexts.iter() {
            match ctx {
                Context::Contract(c) => assert!(c.contract == vault || c.contract == native),
                _ => panic!(),
            }
        }
        let (mut auth, client, sig) = signatures;
        assert!(
            auth.len() >= 37 && auth.slice(0..32) == rp.into() && auth.get(32).unwrap() & 5 == 5
        );
        let mut challenge = [0u8; 43];
        URL_SAFE_NO_PAD
            .encode_slice(signature_payload.to_array(), &mut challenge)
            .unwrap();
        // WebAuthn limited verification algorithm. The signed prefix binds type,
        // challenge, origin and crossOrigin. New fields may follow it.
        let mut expected = Bytes::from_slice(&env, br#"{"type":"webauthn.get","challenge":""#);
        expected.extend_from_slice(&challenge);
        expected.extend_from_slice(br#"","origin":""#);
        expected.append(&origin);
        expected.push_back(34);
        let mut simple = expected.clone();
        simple.push_back(125);
        expected.extend_from_slice(br#","crossOrigin":false"#);
        let end = expected.len();
        assert!(client == simple || (client.len() > end
            && client.slice(0..end) == expected
            && matches!(client.get(end), Some(44) | Some(125))));
        auth.append(&env.crypto().sha256(&client).to_bytes().into());
        let digest = env.crypto().sha256(&auth);
        env.crypto()
            .secp256r1_verify(&Self::public_key(env.clone()), &digest, &sig);
        Ok(())
    }
}
