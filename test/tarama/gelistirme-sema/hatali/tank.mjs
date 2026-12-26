export default {
  policy:"Free volume is capacity minus level. Overflow is true when inflow is greater than the free volume.",
  inputs:{capacity:{min:0,max:10000,example:500},level:{min:0,max:10000,example:200},inflow:{min:0,max:10000,example:100}},
  outputs:{free:{type:"integer"},overflow:{type:"boolean"}},
  fill(d){ const free=d.capacity-d.level; return {free, overflow:d.inflow>=free}; }
};
