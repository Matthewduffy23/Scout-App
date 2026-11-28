import { matchTeamName, normName } from './teamNameMatch';
// Hold-out list (not used to tune the matcher): press / data-site styles.
const LIST = [
 ['Tottenham','Tottenham Hotspur'],['Man United','Manchester United'],['Newcastle Utd','Newcastle United'],['Leicester','Leicester City'],['Ipswich','Ipswich Town'],
 ['Southampton FC','Southampton'],['Everton FC','Everton'],['Fulham FC','Fulham'],['Burnley FC','Burnley'],['Luton','Luton Town'],
 ['Blackburn','Blackburn Rovers'],['Derby','Derby County'],['Portsmouth FC','Portsmouth'],['Oxford Utd','Oxford United'],['Watford FC','Watford'],
 ['Millwall FC','Millwall'],['Charlton','Charlton Athletic'],['Wigan','Wigan Athletic'],['Birmingham','Birmingham City'],['Barnsley FC','Barnsley'],
 ['Peterborough','Peterborough United'],['Lincoln City FC','Lincoln City'],['Rotherham Utd','Rotherham United'],['Leyton Orient','Leyton Orient'],['Reading FC','Reading'],
 ['Atletico Madrid','Atlético Madrid'],['Valencia CF','Valencia'],['RCD Mallorca','Mallorca'],['CA Osasuna','Osasuna'],['Getafe CF','Getafe'],
 ['Bayer 04 Leverkusen','Bayer Leverkusen'],['SC Freiburg','Freiburg'],['FC Augsburg','Augsburg'],['1. FC Union Berlin','Union Berlin'],['Gladbach',"Borussia M'gladbach"],
 ['Bologna FC 1909','Bologna'],['Torino FC','Torino'],['Udinese Calcio','Udinese'],['Genoa CFC','Genoa'],['Como 1907','Como'],
 ['Stade Brestois',null],['FC Nantes','Nantes'],['Toulouse FC','Toulouse'],['RC Strasbourg','Strasbourg'],['Montpellier HSC','Montpellier'],
 ['FC Utrecht','Utrecht'],['SC Heerenveen','Heerenveen'],['Vitoria Guimaraes','Vitória Guimarães'],['Gil Vicente FC','Gil Vicente'],
 ['Kilmarnock FC','Kilmarnock'],['Motherwell FC','Motherwell'],['Dundee United','Dundee United'],
 ['Trabzonspor','Trabzonspor'],['Basaksehir','İstanbul Başakşehir'],['PAOK Thessaloniki','PAOK'],['AEK Athens','AEK Athens'],
 ['Ferencvaros','Ferencváros'],['FC Midtjylland','Midtjylland'],['Brondby IF','Brøndby'],['Rosenborg BK','Rosenborg'],['Molde FK','Molde'],
 ['Palmeiras','Palmeiras'],['Sao Paulo','São Paulo'],['Corinthians','Corinthians'],['Seattle Sounders','Seattle Sounders FC'],['Columbus Crew','Columbus Crew'],
 ['Al Ahli Jeddah','Al Ahli'],['Al Ittihad Jeddah','Al Ittihad'],['Urawa Red Diamonds','Urawa Reds'],['Melbourne Victory','Melbourne Victory'],
];
test('hold-out list', () => {
  const ok = (a, b) => a && b && normName(a) === normName(b);
  const rows = LIST.map(([n, exp]) => { const m = matchTeamName(n); return [n, exp, m && m.key, m && m.how]; });
  console.log(rows.map(([n, exp, got, how]) => `${(got === exp || ok(got, exp)) ? 'OK ' : got == null ? 'MISS' : 'WRONG'} ${n.padEnd(26)} -> ${String(got).padEnd(26)} ${how || ''} (want ${exp})`).join('\n'));
});
