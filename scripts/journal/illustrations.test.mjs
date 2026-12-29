import test from 'node:test';
import assert from 'node:assert/strict';
import {choosePhoto, newsImages} from './illustrer.mjs';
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
