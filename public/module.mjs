export default Object.freeze({id:'prep',name:'Prep Calculator',version:'1.1.0',contract:1,storageSchema:1,backupSchema:1,capabilities:Object.freeze(['offline','backup','calculate']),releaseNotes:'TEST Revision 1: daily and weekly Print / PDF, offline exports and native sharing; unchanged calculation and storage contracts.'});
// Presentation only; canonical calculator units, quantities and exports remain unchanged.
export const PREP_LABELS=Object.freeze(Object.fromEntries([
 ['bacon','Sheets',''],
 ['cheese','Sleeve','3 stacks = 1 sleeve'],
 ['peppers','1/9 Pan','2 peppers = 1 pan'],
 ['beef','Cases','1 cambro = 1 case'],
 ['dogs','Each',''],
 ['jalapenos','1/9 Pan','8 peppers = 1 pan'],
 ['lettuce','Heads','2 heads = 1 pan'],
 ['mushrooms','80 oz Bags','1 bag = 1 pan'],
 ['onions','1/3 Pan','7 onions = 1 pan'],
 ['potatoAM','Bags','3 buckets = 1 bag'],
 ['tomatoes','1/3 Pan','16 tomatoes = 1 pan'],
 ['potatoPM','Bags','3 buckets = 1 bag'],
 ['wraps','Heads','2 heads = 1 pan']
].map(([id,unit,reference])=>[id,Object.freeze({unit,reference})])));
