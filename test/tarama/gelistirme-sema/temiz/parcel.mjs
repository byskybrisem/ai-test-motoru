export default {
  policy:"Volume weight is length times width times height divided by 5000, rounded up. Charged weight is the larger of the actual weight and the volume weight.",
  inputs:{length:{min:1,max:200,example:40},width:{min:1,max:200,example:30},height:{min:1,max:200,example:20},weight:{min:0,max:100,example:3}},
  outputs:{volume:{type:"integer"},charged:{type:"integer"}},
  rate(d){ const volume=Math.ceil(d.length*d.width*d.height/5000); return {volume, charged:Math.max(d.weight,volume)}; }
};
