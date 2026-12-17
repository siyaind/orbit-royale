#!/bin/sh
# Offline execution after the first dependency download. No keys or RPC needed.
set -eu
cd "$(dirname "$0")"
if [ -x "$PWD/.cargo-home/bin/cargo" ]; then
 export CARGO_HOME="$PWD/.cargo-home" RUSTUP_HOME="$PWD/.rustup" PATH="$PWD/.cargo-home/bin:$PATH"
fi
cargo test --locked --lib
stellar contract build
cargo test --locked --test wasm -- --ignored
mkdir -p artifacts
cp target/wasm32v1-none/release/bay_vault.wasm artifacts/bay_vault.wasm
