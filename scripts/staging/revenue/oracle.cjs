'use strict';
// Independently tallied expected totals for the synthetic Dec 26 reporting date.
// Keep this file out of the public directory and the function bundle.
const founders={
  day:[214400,5000,9900,199500,1,2,2,2,1,2,57300,2,1,9900,3,156900,2,92700,3,71000],
  week:[373300,6200,9900,357200,3,2,2,2,2,4,93900,3,3,46500,4,166800,4,129300,2,54300],
  month:[539100,7200,9900,522000,6,3,2,2,2,6,203400,7,4,129300,7,286200,6,165900,1,82800],
};
const staff={day:[1,1,2,74100,1,9900,2,64100],week:[2,2,2,74100,2,36600,1,47400],month:[3,2,2,74100,2,36600,0,0]};
module.exports=(audience,period)=>{
  const [a,b]={day:[26,26],week:[21,27],month:[1,31]}[period];
  const base={audience,period,start:'2026-12-'+String(a).padStart(2,'0'),end:'2026-12-'+b,currency:'CAD'};
  function invoices([failed_count,recovered_count,issued_count,issued_cents,paid_count,paid_cents,outstanding_count,outstanding_cents]){
    return {...base,failed_count,recovered_count,issued_count,issued_cents,paid_count,paid_cents,outstanding_count,outstanding_cents};
  }
  if(audience==='staff')return invoices(staff[period]);
  const [gross_cents,refund_cents,void_cents,net_cents,signups,m,q,h,y,renewal_count,renewal_cents,
    failed,recovered,recovered_cents,...rest]=founders[period];
  return {...invoices([failed,recovered,...rest]),gross_cents,refund_cents,void_cents,net_cents,signups,
    plans:[m,q,h,y].map((active,i)=>({active,months:[1,3,6,12][i],price_cents:[9900,26700,47400,82800][i]})),
    renewal_count,renewal_cents,recovered_cents};
};
