#!/bin/sh
# Development ceremony only. A new setup changes the deployed verification key.
set -eu
umask 077
PATH="$PWD/node_modules/.bin:$PATH"
D=$(mktemp -d)
trap 'rm -rf "$D"' EXIT
snarkjs powersoftau new bn128 11 "$D/start"
openssl rand -hex 64 | snarkjs powersoftau contribute "$D/start" "$D/random" --name="Orbit Testnet"
snarkjs powersoftau prepare phase2 "$D/random" "$D/pot"
for name in ride notes; do
  circom2 "proofs/$name.circom" -l node_modules --wasm --r1cs -o "$D"
  snarkjs groth16 setup "$D/$name.r1cs" "$D/pot" "$D/initial-$name"
  openssl rand -hex 64 | snarkjs zkey contribute "$D/initial-$name" "$D/$name.zkey" --name="Orbit Testnet"
  snarkjs zkey verify "$D/$name.r1cs" "$D/pot" "$D/$name.zkey"
  snarkjs zkey export verificationkey "$D/$name.zkey" "proofs/$name.json"
  cp "$D/$name.zkey" "$D/${name}_js/$name.wasm" proofs/
done
node proofs/key.mjs
