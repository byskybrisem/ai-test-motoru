export default {
  policy:"Billable minutes round the session length up to the next multiple of 15.",
  inputs:{minutes:{min:0,max:600,example:50}},
  outputs:{billable:{type:"integer"}},
  bill(d){ return {billable:Math.floor(d.minutes/15)*15}; }
};
