// Illustrative three-level change criterion. No solver or CAE runtime.
export const rule={
  sdkVersion:1,id:'example.mesh.stability',version:'1.0.0',refs:['levels'],
  criterion:'Three decreasing mesh sizes, shrinking absolute change, final change <= 1% of final response.',
  outcomes:{
    STABLE:{status:'passed',reason:'Three-level response check met'},
    INCREASING:{status:'failed',reason:'Response changes did not shrink'},
    ORDER:{status:'failed',reason:'Mesh sizes must decrease and stay positive'},
    UNSTABLE:{status:'failed',reason:'Final relative change exceeds the limit'},
    INCOMPLETE:{status:'unverified',reason:'Need three finite size/response pairs and a nonzero final response'},
  },
  evaluate({evidence:{levels}}) {
    const unknown={status:'unverified',code:'INCOMPLETE'};
    if(!Array.isArray(levels) || levels.length!==3 ||
       !levels.every(x=>Array.isArray(x) && x.length===2 && x.every(Number.isFinite))) return unknown;
    const [[h1,a],[h2,b],[h3,c]]=levels;
    if (!(h1>h2 && h2>h3 && h3>0)) return {status:'failed',code:'ORDER'};
    const first=Math.abs(b-a), last=Math.abs(c-b);
    if (!c || !Number.isFinite(first) || !Number.isFinite(last)) return unknown;
    if (last>=first && last>0) return {status:'failed',code:'INCREASING'};
    if (100*last>Math.abs(c)) return {status:'failed',code:'UNSTABLE'};
    return {status:'passed',code:'STABLE'};
  }
};
