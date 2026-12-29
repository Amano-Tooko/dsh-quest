export const rule={
  sdkVersion:1,id:'example.template.count',version:'1.0.0',refs:['count'],
  criterion:'At least ten items counted',
  outcomes:{
    ENOUGH:{status:'passed',reason:'Count meets minimum'},
    SHORT:{status:'failed',reason:'Count below minimum'},
    UNKNOWN:{status:'unverified',reason:'Count is not a nonnegative integer'}
  },
  evaluate({evidence:{count}}) {
    if(!Number.isSafeInteger(count) || count<0) return {status:'unverified',code:'UNKNOWN'};
    return count>=10 ? {status:'passed',code:'ENOUGH'} : {status:'failed',code:'SHORT'};
  }
};
