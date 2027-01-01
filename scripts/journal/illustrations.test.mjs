import {searchEdition, frontImages, feedImages} from './recherche-photos.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {choosePhoto, directLead, newsImages} from './illustrer.mjs';
import {imageCandidates, imageMetadata} from '../../site/photo-article.mjs';

const host = 'https://media.example';
const article = host + '/politique/annonce';
const markup = data => '<script type="application/ld+json">' + JSON.stringify(data) + '</script>';

test('Une image sociale absente ou trop petite laisse la place au visuel de l’article', () => {
  const html = '<meta property="og:image" content="/images/large/null">'
    + '<meta property="og:image" content="/vignette.jpg"><meta property="og:image:width" content="80">'
    + markup({'@type':'NewsArticle', image:['/images/reportage.jpg?version=1&large=oui'],
      publisher:{logo:'https://media.example/marque.jpg'}});
  assert.equal(imageMetadata(html, article).src, host + '/images/reportage.jpg?version=1&large=oui');
});

test('Graphes et image principale : ignorer auteur, publicités, scripts cassés et doublons', () => {
  const html = '<script type="application/ld+json">{</script>'
    + markup({'@graph':[
      {'@type':'Organization',image:'/societe.png'},
      {'@type':'Person',image:'/portrait.jpg'},
      {'@type':'NewsArticle',image:{'@id':'#photo'}},
      {'@id':'#photo','@type':'ImageObject',contentUrl:'/presse.jpg',caption:'La séance'}
    ]}) + '<article><figure><img src="/presse.jpg"></figure></article><aside><img src="/pub.jpg"></aside>';
  assert.deepEqual(imageCandidates(html,article), [{src:host + '/presse.jpg',alt:'La séance'}]);
});

test('La première figure utilise sa grande taille et conserve les paramètres du média', () => {
  const html = '<header><img src="/banniere.jpg"></header><article><figure>'
    + '<img src="data:image/png;base64,abc" data-srcset="/petit.jpg 260w, /grand.jpg?a=2&amp;b=3 980w">'
    + '</figure></article>';
  assert.equal(imageMetadata(html,article).src,host + '/grand.jpg?a=2&b=3');
});

test('Aucun choix par défaut parmi les logos, les liens non HTTPS et les autres sujets', () => {
  assert.deepEqual(imageCandidates('<meta property="og:image" content="/logo.png">'
    + '<meta name="twitter:image" content="http://exemple.org/danger.jpg">'
    + '<article><p>Résumé</p></article><figure><img src="/autre.jpg"></figure>',article), []);
});

test('Plan du média : exiger le lien exact et distinguer des sujets de même nom', () => {
  const xml = '<urlset><url><loc>'+article+'-suite</loc><image:image><image:loc>'+host+'/suite.jpg</image:loc></image:image></url>'
    + '<url><loc>'+article+'</loc><image:image><image:loc>'+host+'/photo.jpg?a=1&amp;b=2</image:loc>'
    + '<image:caption><![CDATA[Le &amp; média]]></image:caption></image:image></url>'
    + '<url><loc>'+host+'/x</loc><image:loc>https://autre.example/z.png</image:loc></url></urlset>';
  const photos = newsImages(xml,host);
  assert.equal(photos.size,2);
  assert.equal(photos.get(article).src,host+'/photo.jpg?a=1&b=2');
  assert.equal(photos.has(article+'-autre'),false);
});

test('Une photo inaccessible est remplacée avant de solliciter le plan', async t => {
  const html = '<meta property="og:image" content="/brisee.jpg"><meta name="twitter:image" content="/correcte.jpg">';
  t.mock.method(globalThis,'fetch',url=>{
    assert.equal(url,article);
    const response = new Response(html,{headers:{'content-type':'text/html'}});
    Object.defineProperty(response,'url',{value:url});
    return response;
  });
  const result=await choosePhoto(article,async image=>{
    if (image.src.endsWith('/brisee.jpg')) throw Error('404');
    return image;
  });
  assert.equal(result.src,host+'/correcte.jpg');
});

test('Une page refusée peut être illustrée par son plan public exact, lu une fois par domaine', async t => {
  let reads=0;
  t.mock.method(globalThis,'fetch',url=>{
    const status = url.startsWith(article) ? 403 : 200;
    const robots = url.endsWith('robots.txt');
    const index = url === host+'/sitemap-news.xml';
    if (index) reads++;
    const body = robots ? 'Sitemap: '+host+'/sitemap-news.xml' :
      '<urlset><url><loc>'+article+'</loc><image:loc>'+host+'/couverture.jpg</image:loc></url></urlset>';
    const response = new Response(body,{status,headers:{'content-type':robots?'text/plain':'application/xml'}});
    Object.defineProperty(response,'url',{value:url});
    return response;
  });
  assert.equal((await choosePhoto(article+'?utm_source=presse',img=>img)).src,host+'/couverture.jpg');
  await assert.rejects(choosePhoto(article+'-autre',img=>img),/403/);
  assert.equal(reads,1);
});


function topic(id, ...urls) {
  return {id, sources: urls.map(url => ({url, label:'Presse', kind:'article'}))};
}

function searchOptions(overrides = {}) {
  return {
    prepare: async photo => ({name:photo.src, photo}),
    save: async saved => saved,
    recover: async () => null,
    publish: () => {},
    deadline: Date.now() + 5000,
    ...overrides
  };
}

test('Exécuter une passe complète avant la suivante, sans réinterroger les articles illustrés',async () => {
  const calls = [];
  const published = [];
  const a = host+'/un', b = host+'/deux', c = host+'/trois';
  const result = await searchEdition([topic('a',a),topic('b',b),topic('c',c),topic('d',c)], searchOptions({
    concurrency: 1,
    page:async url => {
      calls.push('html '+url);
      return {url,html:'<meta property="og:image" content="'+url+'.jpg"><meta name="twitter:image" content="'+url+'-deux.jpg">'};
    },
    prepare:async photo => {
      calls.push('img '+photo.src);
      if (photo.src === b+'.jpg' || photo.src.startsWith(c)) throw Error('404');
      return {name:photo.src};
    },
    index:async url => {
      calls.push('xml '+url);
      return {src:host+'/secours.jpg'};
    },
    publish:item => published.push(item.id)
  }));
  assert.deepEqual(published,['a','b','c','d']);
  assert.equal(result.missing.length,0);
  assert.equal(calls.filter(s=>s==='html '+c).length,1);
  assert.equal(calls.filter(s=>s==='img '+host+'/secours.jpg').length,1);
  assert.ok(calls.indexOf('html '+c)<calls.indexOf('img '+b+'-deux.jpg'));
  assert.ok(calls.indexOf('img '+b+'-deux.jpg')<calls.indexOf('xml '+c));
  assert(!calls.includes('xml '+b));
  assert(!calls.includes('img '+a+'-deux.jpg'));
});

test('Pas de répétition des refus HTTP, une relance au plus pour une panne temporaire',async () => {
  const first=host+'/refuse', second=host+'/incident';
  const calls=[];
  const result=await searchEdition([topic('refus',first),topic('panne',second)],searchOptions({
    page:async url => {
      calls.push(url);
      if(url===second&&calls.filter(x=>x===second).length===2) {
        return {url,html:'<meta property="og:image" content="/image.jpg">'};
      }
      throw Object.assign(Error('HTTP'),{status:url===first?403:503});
    },
    index:async()=>null
  }));
  assert.equal(calls.filter(x=>x===first).length,1);
  assert.equal(calls.filter(x=>x===second).length,2);
  assert.deepEqual(result.missing.map(t=>t.id),['refus']);
});

test('Accueil de presse : une seule lecture et aucune attribution au sujet voisin',async () => {
  const pub='https://www.leparisien.fr';
  const asset='https://cdn.images.arcpublishing.com/leparisien/reportage.jpg';
  const entries=[
    {canonical_url:'/departement/actualite',promo_items:{basic:{url:asset,width:880}}},
    {canonical_url:'/petite',promo_items:{basic:{url:asset,width:80}}},
    {canonical_url:'https://tiers.example/article',promo_items:{basic:{url:asset}}},
    {canonical_url:'/autre',promo_items:{basic:{url:'https://tiers.example/visuel.jpg'}}}
  ];
  const html='<script>Fusion.contentCache='+JSON.stringify({list:entries})+';Fusion.layout="home";</script>';
  assert.equal(frontImages(html).size,1);
  let hits=0;
  const result=await searchEdition([topic('bon',pub+'/departement/actualite'),topic('voisin',pub+'/departement/actualite-bis')],searchOptions({
    index:async()=>null,
    page:async url=>{
      if(url!==pub+'/') throw Object.assign(Error('Refus'),{status:403});
      hits++;
      return {html,url};
    }
  }));
  assert.equal(hits,1);
  assert.deepEqual(result.missing.map(t=>t.id),['voisin']);
});

test('Le budget écoulé interdit toute requête et les publications sociales sont ignorées',async () => {
  let requests=0;
  const opts=searchOptions({page:async()=>{requests++},index:async()=>{requests++},recover:async()=>{requests++}});
  await searchEdition([topic('a',article)],{...opts,deadline:Date.now()-1});
  await searchEdition([{id:'b',sources:[{kind:'post',url:article}]}],opts);
  assert.equal(requests,0);
});

test('La photo X est réservée aux sujets encore manquants et son crédit conserve le bon lien',async()=>{
  const img='https://pbs.twimg.com/media/Photo_123.jpg';
  const post={kind:'post',url:'https://x.com/presse/status/123',label:'Journal',photo:img};
  const covered=topic('illustre',article);
  covered.sources.push(post);
  const empty=topic('sans');
  empty.sources.push({...post,url:'https://x.com/presse/status/456'});
  const fake=topic('rejet');
  fake.sources.push({...post,photo:'https://invalid.example/visuel.jpg'});
  const renders=[];
  const calls=[];
  const result=await searchEdition([covered,empty,fake],searchOptions({
    page:async url=>({url,html:'<meta property="og:image" content="/priorite.jpg">'}),
    prepare:async photo=>{calls.push(photo.src);return {name:photo.src}},
    publish:(item,asset)=>renders.push([item.id,asset.source.url]),
    index:async()=>null
  }));
  assert.deepEqual(calls,[host+'/priorite.jpg',img]);
  assert.deepEqual(renders,[['illustre',article],['sans',empty.sources[0].url]]);
  assert.deepEqual(result.missing.map(s=>s.id),['rejet']);
});

test('Après expiration, une photo directe du post cité remplace le tirage avec son crédit', async () => {
  const post = {kind:'post', label:'Média', url:'https://x.com/presse/status/123',
    photo:'https://pbs.twimg.com/media/exemple.jpg'};
  const lead = {date:'2026-12-30', edition:20, topic:{id:'budget', title:'Budget', sources:[post]}};
  const record = {date:lead.date, edition:20, topicId:'budget',
    image:{src:host+'/photo.jpg', sourceUrl:post.url, file:'ancien.webp'}};
  const load = async src => ({direct:src === post.photo, bytes:Buffer.from('jpeg')});
  const result = await directLead(lead, record, load);
  assert.deepEqual(result.image, {src:post.photo, sourceUrl:post.url, source:post.label, alt:'Budget'});
  assert.equal(await directLead(lead, record, async () => ({direct:false})), null);
  assert.equal(await directLead({...lead, topic:{id:'autre',sources:[]}}, record, load), null);
});

test('Le flux du JDD associe la photo au lien précis même si la page refuse la lecture', async () => {
  const origin = 'https://www.lejdd.fr';
  const link = origin + '/politique/financement-123';
  const src = 'https://resize-lejdd.lanmedia.fr/var/jdd/photo.jpg?v=1&test=2';
  const rss = '<rss><channel><item><link>' + link + '-autre</link>' +
    '<media:content url="https://static.lejdd.fr/voisin.jpg"/></item>' +
    '<item><link>' + link + '</link><media:content url="https://exemple.fr/faux.jpg"/>' +
    '<media:content url="' + src.replace('&', '&amp;') + '" type="image/jpeg"/></item></channel></rss>';
  const published = [];
  let calls = 0;
  const result = await searchEdition([topic('rn',link+'?utm_medium=x'),topic('autre',link+'-absent')],
    searchOptions({
      page:async url => {
        if (url !== origin+'/rss.xml') throw Object.assign(Error('403'), {status:403});
        calls++;
        return {url,html:rss};
      },
      index:async () => null,
      publish:(item, result) => published.push([item.id,result.name])
    }));
  assert.equal(calls,1);
  assert.deepEqual(published,[['rn',src]]);
  assert.deepEqual(result.missing.map(t=>t.id),['autre']);
});

test('Europe 1 : les traceurs du flux ne modifient pas le numéro de l’article', () => {
  const origin = 'https://www.europe1.fr';
  const url = origin + '/politique/budget-99';
  const src = 'https://static.europe1.fr/var/actualite.jpeg';
  const xml = '<item><link>' + url + '?at_medium=RSS&amp;amp;at_campaign=Journal</link>' +
    '<enclosure type="audio/mpeg" url="https://static.europe1.fr/radio.mp3"/>' +
    '<enclosure type="image/jpeg" url="' + src + '"/></item>';
  const photos = feedImages(xml, origin);
  assert.equal(photos.get(url).src, src);
  assert.equal(photos.has(url + '-autre'), false);
});

test('Sud Radio : garder la photo de une WordPress, ignorer les émoticônes et images du corps', () => {
  const origin = 'https://www.sudradio.fr';
  const url = origin + '/societe/reportage';
  const src = origin + '/wp-content/uploads/visuel.jpg';
  const xml = '<item><link><![CDATA[' + url + ']]></link><description><![CDATA[' +
    '<img src="' + origin + '/wp-content/uploads/inscription.png"/>' +
    '<img src="' + src + '" class="attachment-une wp-post-image"/>' +
    ']]></description></item>';
  assert.equal(feedImages(xml,origin).get(url).src,src);
  assert.equal(feedImages(xml.replace('wp-post-image','wp-smiley'),origin).size,0);
});

test('CNEWS : une notice sans visuel reste vide, même si la suivante est illustrée', () => {
  const origin = 'https://www.cnews.fr';
  const url = origin + '/france/recit';
  const xml = '<item><link>' + url + '</link></item><item><link>' + url + '?id=2</link>' +
    '<media:thumbnail url="https://static.cnews.fr/second.jpg?a=2&amp;b=3"/></item>';
  const images = feedImages(xml, origin);
  assert.equal(images.has(url),false);
  assert.equal(images.get(url + '?id=2').src,'https://static.cnews.fr/second.jpg?a=2&b=3');
  assert.equal(feedImages(xml.replace('static.cnews.fr','static.cnews.fr.exemple.fr'), origin).size,0);
});

test('Un flux en panne ou redirigé laisse les autres méthodes travailler', async () => {
  for (const redirect of [true, false]) {
    const url = 'https://www.cnews.fr/monde/page';
    const result = await searchEdition([topic('test',url)], searchOptions({
      page:async address => {
        if (redirect && address.endsWith('/rss.xml')) {
          return {url:host,html:'<item><link>'+url+'</link><enclosure url="https://static.cnews.fr/a.jpg"/></item>'};
        }
        throw Object.assign(Error('403'),{status:403});
      },
      index:async () => ({src:host+'/officiel.jpg', alt:''}),
      publish:(_, photo) => assert.equal(photo.name,host+'/officiel.jpg')
    }));
    assert.equal(result.missing.length,0);
  }
});

test('Un article illustré se passe de flux et un domaine inconnu ne déclenche aucune découverte', async () => {
  const pageUrl = 'https://www.cnews.fr/france/une';
  const requests = [];
  const illustration = 'https://static.cnews.fr/photo.jpg';
  const result = await searchEdition([topic('une',pageUrl),topic('voisin',article)],searchOptions({
    page:async url => {
      requests.push(url);
      return {url,html:'<meta property="og:image" content="' + illustration + '">'};
    },
    index:async () => null
  }));
  assert.deepEqual(requests.sort(), [article,pageUrl].sort());
  assert.equal(result.missing.length,0);
});
