import assert from 'node:assert/strict';

// Références courtes, valables pour une seule révision et un seul créneau.
// fromHistory renvoie la même sélection ordonnée lors de la publication.
export const indexedPosts = tweets => tweets.map((post,i)=>({id:'p'+(i+1),post}));

export function resolvePosts(draft, tweets) {
  const posts=new Map(indexedPosts(tweets).map(({id,post})=>[id,post]));
  function hydrate(item) {
    if(item.p===undefined)return item; // Ancien format toujours accepté.
    assert(!item.posts, 'Deux formats de publications dans une fiche');
    assert(Array.isArray(item.p)&&item.p.length, 'Références de publications absentes');
    assert.equal(new Set(item.p).size,item.p.length,'Référence répétée');
    return {...item,posts:item.p.map(id=>{
      const p=posts.get(id);
      assert(p,'Publication inconnue dans cette révision : '+id);
      return {heure:p.published_at,compte:p.author_name,extrait:p.text};
    })};
  }
  return {...draft,sections:(draft.sections||[]).map(s=>({...s,topics:s.topics.map(hydrate)})),updates:(draft.updates||[]).map(hydrate)};
}
