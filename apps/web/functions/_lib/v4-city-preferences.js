/** Public city names only, not résumé text or location tracking. */
export function normalizePreferredCities(value){
 if(!Array.isArray(value))return [];
 const chosen=[],seen=new Set();
 for(const raw of value){
  if(typeof raw!=='string')continue;
  const city=raw.normalize('NFKC').trim().replace(/\s+/g,' ');
  if(city.length<2||city.length>40||!/^[\p{L}\p{N}·\s-]+$/u.test(city))continue;
  const key=city.toLocaleLowerCase();
  if(seen.has(key))continue;
  seen.add(key);chosen.push(city);
  if(chosen.length>=10)break;
 }
 return chosen;
}
export function searchPreferenceContext(role,preferredCities){
 const base=typeof role==='string'?role.trim():'';
 const cities=normalizePreferredCities(preferredCities);
 if(!cities.length)return base;
 return [base,'求职优先城市：'+cities.join('、')+
  '。优先考虑这些城市的相关机会，但全国其他中国大陆城市的真实适配岗位也应继续搜索、核验和推荐，不得将非优先城市排除。推荐时解释城市符合程度。'].filter(Boolean).join('；');
}
