export default {
  policy:"Water need is area times rate. Skip watering when rainfall is at least the need.",
  inputs:{area:{min:0,max:1000,example:12},rate:{min:0,max:50,example:4},rainfall:{min:0,max:5000,example:30}},
  outputs:{need:{type:"integer"},skip:{type:"boolean"}},
  plan(d){ const need=d.area*d.rate; return {need, skip:d.rainfall>=need}; }
};
