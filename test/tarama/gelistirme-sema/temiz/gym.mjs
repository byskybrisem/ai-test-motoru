export default {
  policy:"Remaining months is the end month minus the current month and is never negative.",
  inputs:{end:{min:0,max:240,example:14},current:{min:0,max:240,example:9}},
  outputs:{remaining:{type:"integer"}},
  left(d){ return {remaining:Math.max(0,d.end-d.current)}; }
};
