// The range and threshold are part of the reviewed rule, never task parameters.
const days=new Set();
for(let d=Date.UTC(2021,0,1);d<Date.UTC(2026,0,1);d+=86400000)
  days.add(new Date(d).toISOString().slice(0,10));

export const calendar={
  sdkVersion:1,id:'example.rain.calendar',version:'1.0.0',refs:['rows'],
  criterion:'2021-01-01 through 2025-12-31. Unique days, nonnegative values and at most 5% missing.',
  measurements:['days','missing'],
  outcomes:{
    COVERED:{status:'passed',reason:'Coverage meets the threshold'},
    GAPS:{status:'failed',reason:'Too many days are missing'},
    INVALID_DATE:{status:'failed',reason:'Invalid or out-of-range date'},
    DUPLICATE:{status:'failed',reason:'Duplicate date'},
    NEGATIVE:{status:'failed',reason:'Negative rainfall'},
    MALFORMED:{status:'unverified',reason:'Need daily date and finite numeric rainfall pairs'},
  },
  evaluate({evidence:{rows}}) {
    const malformed={status:'unverified',code:'MALFORMED'};
    if (!Array.isArray(rows) || !rows.length) return malformed;
    const seen=new Set();
    let incomplete=false;
    for (const row of rows) {
      if (!Array.isArray(row) || row.length!==2 || typeof row[0]!=='string') {
        incomplete=true;
        continue;
      }
      const [date,mm]=row;
      if (!days.has(date)) return {status:'failed',code:'INVALID_DATE'};
      if (seen.has(date)) return {status:'failed',code:'DUPLICATE'};
      if (!Number.isFinite(mm)) incomplete=true;
      else if (mm<0) return {status:'failed',code:'NEGATIVE'};
      seen.add(date);
    }
    if (incomplete) return malformed;
    const missing=days.size-seen.size;
    const measurements={days:days.size,missing};
    return missing*100<=5*days.size ? {status:'passed',code:'COVERED',measurements}
      : {status:'failed',code:'GAPS',measurements};
  }
};

export const unit={
  sdkVersion:1,id:'example.rain.unit',version:'1.0.0',refs:['metadata'],
  criterion:'A declared daily rainfall unit of mm is required.',
  outcomes:{
    MM:{status:'passed',reason:'Millimetres declared'},
    WRONG_UNIT:{status:'failed',reason:'Declared unit differs from mm'},
    NO_UNIT:{status:'unverified',reason:'Unit missing or unknown'},
  },
  evaluate({evidence:{metadata}}) {
    const u=metadata?.unit;
    if (typeof u!=='string' || !u.trim() || /^(unknown|n\/a|\?)$/i.test(u.trim()))
      return {status:'unverified',code:'NO_UNIT'};
    return u==='mm' ? {status:'passed',code:'MM'} : {status:'failed',code:'WRONG_UNIT'};
  }
};
export const rules=[calendar,unit];
