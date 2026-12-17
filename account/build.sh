#!/bin/sh
set -eu
cd "$(dirname "$0")"
if [ -x ../stellar/.cargo-home/bin/cargo ]; then
 export CARGO_HOME="$PWD/../stellar/.cargo-home" RUSTUP_HOME="$PWD/../stellar/.rustup" PATH="$PWD/../stellar/.cargo-home/bin:$PATH"
fi
export CARGO_TARGET_DIR="$PWD/../stellar/target"
stellar contract build
cp "$CARGO_TARGET_DIR/wasm32v1-none/release/orbit_passkey.wasm" ../stellar/artifacts/
