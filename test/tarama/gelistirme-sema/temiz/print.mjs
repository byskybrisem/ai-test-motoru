export default {
  policy:"Cost is pages times price per page plus the setup fee. Color pages cost twice the price per page.",
  inputs:{pages:{min:0,max:1000,example:20},color:{min:0,max:1000,example:5},perPage:{min:0,max:500,example:10},setup:{min:0,max:5000,example:150}},
  outputs:{cost:{type:"integer"}},
  quote(d){ return {cost:(d.pages-d.color)*d.perPage+d.color*2*d.perPage+d.setup}; }
};
