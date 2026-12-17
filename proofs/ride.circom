pragma circom 2.1.6;
include "circomlib/circuits/poseidon.circom";
include "circomlib/circuits/bitify.circom";

// The public signals in order are commitment, packed, context.
// Context binds each plan to one wallet and one competition.
template Ride() {
    signal input context;
    signal input stamina[3];
    signal input boost[3];
    signal input salt;
    signal output commitment;
    signal output packed;
    component range[3];
    signal pace[3];
    for (var i=0; i<3; i++) {
        range[i] = Num2Bits(7);
        range[i].in <== stamina[i];
        boost[i] * (boost[i]-1) === 0;
        pace[i] <== stamina[i] + boost[i]*8;
    }
    stamina[0]+stamina[1]+stamina[2] === 100;
    boost[0]+boost[1]+boost[2] === 1;
    packed <== pace[0]+pace[1]*128+pace[2]*16384;
    component h = Poseidon(4);
    h.inputs[0] <== context;
    h.inputs[1] <== salt;
    h.inputs[2] <== stamina[0]+stamina[1]*128+stamina[2]*16384;
    h.inputs[3] <== boost[0]+2*boost[1]+4*boost[2];
    commitment <== h.out;
}
component main {public [context]} = Ride();
