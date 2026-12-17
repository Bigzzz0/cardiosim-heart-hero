// Diff by pocket rather than array order: the engine moves edited entries last.
// Never infer an individual edit from a bulk restore or reset.
export function changedPocket(before:readonly string[],after:readonly string[]) {
  const slots=(values:readonly string[])=>new Map(values.map(value=>{
    const [key,card]=value.split('::');
    return [key,card] as const;
  }));
  const old=slots(before), next=slots(after);
  const changed=[...new Set([...old.keys(),...next.keys()])].filter(key=>old.get(key)!==next.get(key));
  if(changed.length!==1) return null;
  return {id:changed[0],previous:old.get(changed[0])};
}
