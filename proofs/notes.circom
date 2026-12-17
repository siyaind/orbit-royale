pragma circom 2.1.6;
include "circomlib/circuits/poseidon.circom";
include "circomlib/circuits/bitify.circom";

// Isolated feasibility circuit. Never grants, moves or redeems live BAY.
template Notes() {
    signal input value[3];
    signal input blind[3];
    signal output note[3];
    component h[3];
    component range[3];
    for(var i=0; i<3; i++){
        range[i]=Num2Bits(32);
        range[i].in <== value[i];
        h[i]=Poseidon(2);
        h[i].inputs[0] <== value[i];
        h[i].inputs[1] <== blind[i];
        note[i] <== h[i].out;
    }
    value[0] === value[1]+value[2];
}
component main = Notes();
