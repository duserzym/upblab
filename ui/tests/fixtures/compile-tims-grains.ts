// Entirely invented AH2-2-shaped sample: three dated grains, nine linked laser
// spots, 32 laser-only grains, one unlinked spot, and a fraction without a date row.
import { workbenchFixtures, reviewBatch, dates, acquisitions, overview, compileLaserRows } from './review5b';
import { session } from './review';
import { concordia, U238_U235 } from '../../src/lib/concordia';
export const focusedSample = '019d0000-0000-7000-8000-000000000124';
export const focusedMount = '019d0000-0000-7000-8000-000000000123';
export const focusedName = 'Invented AH2-2-shaped sample';
export const focusedGrains = Array.from({length:3},(_,i)=>`019d0000-0000-7000-8000-${String(200+i).padStart(12,'0')}`);
const links = [0,0,1,1,1,2,2,2,2];
export const focusedLaser = Array.from({length:42},(_,i)=>{
 const dated=i<links.length,age=dated?550+links[i]*.02:1800+i*12,[x,y]=concordia(age*1e6),ratio76=x/y/U238_U235;
 return {...compileLaserRows[i],acquisition_id:`focused-laser-${i}`,spot_id:`focused-spot-${i}`,label:`Invented spot ${i+1}`,
   session_id:session.id,session_key:'Invented AH-shaped laser',sample_id:focusedSample,sample_name:focusedName,
   mount_id:focusedMount,mount_label:null,grain_id:dated?focusedGrains[links[i]]:i===41?null:`focused-laser-only-${i}`,
   grain_label:dated?`G${links[i]+1}`:i===41?null:`Laser ${i+1}`,
   preferred_date:age,preferred_date_2e:1,'206Pb/238U_age':age,'206Pb/238U_age_2e':1,
   '207Pb/235U':x,'207Pb/235U_2e':x*.002,'206Pb/238U':y,'206Pb/238U_2e':y*.002,
   '238U/206Pb':1/y,'238U/206Pb_2e':.002/y,'207Pb/206Pb':ratio76,'207Pb/206Pb_2e':ratio76*.002,
   'disc%':0,preferred_date_pass:true};
});
export const focusedFractions=reviewBatch.fractions.slice(0,4).map((f,i)=>({...f,
 name:`Invented fraction ${i+1}`,sample:{id:focusedSample,name:focusedName},
 sources:[{...reviewBatch.fractions[0].sources[0],id:`focused-source-${i}`,grain_id:focusedGrains[i%3],grain_label:`G${i%3+1}`,
   mount_id:focusedMount,mount_label:null,spot_id:`focused-spot-${[0,2,5,0][i]}`,atlas_spot_id:null,loose_grain_id:null,retired_at:null}],
}));
export const focusedDates=dates.slice(0,3).map((d,i)=>({...d,fraction_id:focusedFractions[i].id,is_current:i!==2,ever_approved:i!==2}));
export const focusedRuns=acquisitions.slice(0,4).map((run,i)=>({...run,fraction_id:focusedFractions[i].id}));
export const focusedOverview=focusedFractions.map((f,i)=>({...overview[i],fraction_id:f.id,sample_id:focusedSample,name:f.name,
 // Deliberately omit the acquisition details from the sample overview. Both
 // interactive selection and restart must resolve the same stored run dates.
 runs:[],current_date:i<2?focusedDates[i]:null,latest_date:focusedDates[i]??null,date_revision_count:i<3?1:0,
}));
export const focusedFixtures:Record<string,unknown>={...workbenchFixtures,
 '/v1/samples?limit=200&q=':[{id:focusedSample,name:focusedName}],
 [`/v1/samples/${focusedSample}`]:{id:focusedSample,name:focusedName},
 [`/v1/mounts/${focusedMount}`]:{id:focusedMount,label:'Invented registered mount'},
 [`/v1/samples/${focusedSample}/results?limit=200`]:{rows:focusedLaser},
 [`/v1/fractions?limit=200&sample=${focusedSample}`]:focusedFractions,
 [`/v1/samples/${focusedSample}/loose-grains?limit=200`]:[],
 [`/v1/tims/reduction/fractions?limit=200&sample_id=${focusedSample}`]:focusedOverview,
 '/v1/tims/reduction/acquisitions?limit=200':focusedRuns,
 '/v1/tims/reduction/date-revisions/details':{items:focusedDates,missing_ids:[],remaining_ids:[],too_large_ids:[],partial:false},
};
