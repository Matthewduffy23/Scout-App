import { matchTeamName } from './teamNameMatch';
// [typed name, expected crest-map club or null when it shouldn't match]
export const LIST = [
 ['Man Utd','Manchester United'],['Man City','Manchester City'],['Arsenal','Arsenal'],['Liverpool FC','Liverpool'],['Chelsea','Chelsea'],
 ['Spurs','Tottenham Hotspur'],['Newcastle','Newcastle United'],['Aston Villa','Aston Villa'],['West Ham','West Ham United'],['Brighton & Hove Albion','Brighton'],
 ['Wolves','Wolverhampton Wanderers'],["Nott'm Forest",'Nottingham Forest'],['AFC Bournemouth','Bournemouth'],['Crystal Palace FC','Crystal Palace'],['Brentford FC','Brentford'],
 ['Leeds Utd','Leeds United'],['Sheffield Utd','Sheffield United'],['Sheff Wed','Sheffield Wednesday'],['West Brom','West Bromwich Albion'],['QPR','Queens Park Rangers'],
 ['Middlesbrough','Middlesbrough'],['Norwich','Norwich City'],['Coventry','Coventry City'],['Hull City AFC',null],['Stoke','Stoke City'],
 ['Preston NE','Preston North End'],['Swansea','Swansea City'],['Cardiff City FC','Cardiff City'],['Plymouth Argyle','Plymouth Argyle'],['Bristol City','Bristol City'],
 ['MK Dons','Milton Keynes Dons'],['Wrexham AFC','Wrexham'],['Stockport','Stockport County'],['Huddersfield','Huddersfield Town'],['Bolton','Bolton Wanderers'],
 ['Real Madrid CF','Real Madrid'],['FC Barcelona','Barcelona'],['Atlético de Madrid','Atlético Madrid'],['Athletic Bilbao','Athletic Bilbao'],['Real Betis Balompié','Real Betis'],
 ['Sevilla FC','Sevilla'],['Villarreal CF','Villarreal'],['Real Sociedad','Real Sociedad'],['Celta Vigo','Celta Vigo'],['Girona FC','Girona'],
 ['FC Bayern München','Bayern München'],['Bayern Munich','Bayern München'],['Borussia Dortmund','Borussia Dortmund'],['Leverkusen','Bayer Leverkusen'],['RB Leipzig','RB Leipzig'],
 ["Borussia Mönchengladbach","Borussia M'gladbach"],['VfB Stuttgart','Stuttgart'],['Eintracht Frankfurt','Eintracht Frankfurt'],['1. FC Köln','Köln'],['FC St. Pauli','St. Pauli'],
 ['Hamburger SV','Hamburger SV'],['1. FSV Mainz 05','Mainz 05'],['TSG Hoffenheim','Hoffenheim'],['Werder Bremen','Werder Bremen'],['VfL Wolfsburg','Wolfsburg'],
 ['Inter','Internazionale'],['Inter Milan','Internazionale'],['AC Milan','Milan'],['Juventus FC','Juventus'],['SSC Napoli','Napoli'],['AS Roma','Roma'],['SS Lazio','Lazio'],['Atalanta BC','Atalanta'],['ACF Fiorentina','Fiorentina'],
 ['PSG','PSG'],['Paris Saint-Germain','PSG'],['Olympique de Marseille','Olympique Marseille'],['Lyon','Olympique Lyonnais'],['AS Monaco','Monaco'],['LOSC Lille','Lille'],['OGC Nice','Nice'],['RC Lens','Lens'],['Stade Rennais','Rennes'],
 ['Ajax Amsterdam','Ajax'],['PSV Eindhoven','PSV'],['Feyenoord Rotterdam','Feyenoord'],['AZ Alkmaar','AZ'],['FC Twente','Twente'],
 ['SL Benfica','Benfica'],['FC Porto','Porto'],['Sporting Lisbon','Sporting CP'],['SC Braga','Sporting Braga'],
 ['Celtic FC','Celtic'],['Rangers FC','Rangers'],['Hearts','Hearts'],['Hibs','Hibernian'],['Aberdeen FC','Aberdeen'],['St Mirren','St. Mirren'],
 ['Club Brugge KV','Club Brugge'],['RSC Anderlecht','Anderlecht'],['KRC Genk','Genk'],
 ['Galatasaray SK','Galatasaray'],['Fenerbahce','Fenerbahçe'],['Besiktas','Beşiktaş'],
 ['Olympiakos','Olympiacos Piraeus'],['Red Star Belgrade','Crvena Zvezda'],['Dinamo Zagreb','Dinamo Zagreb'],['RB Salzburg','Salzburg'],['Young Boys','Young Boys'],['FC Basel 1893','Basel'],
 ['Bodo/Glimt','Bodø / Glimt'],['Malmo FF','Malmö FF'],['FC Copenhagen','København'],['Shakhtar Donetsk','Shakhtar Donetsk'],['Slavia Prague','Slavia Praha'],['Legia Warsaw','Legia Warszawa'],
 ['LA Galaxy','Los Angeles Galaxy'],['Inter Miami CF','Inter Miami'],['Flamengo','Flamengo'],['Boca Juniors','Boca Juniors'],['River Plate','River Plate'],['Al-Hilal','Al Hilal'],['Al Nassr FC','Al Nassr'],
 ['Manchester',null],['Sheffield',null],['Bristol',null],['Real',null],['United',null],['Random Town XI',null],
];
test('badge matching on a real mixed list', () => {
  const rows = LIST.map(([n, exp]) => { const m = matchTeamName(n); return { n, exp, got: m ? m.key : null, how: m ? m.how + (m.score ? ' ' + m.score : '') : '' }; });
  const out = rows.map(r => `${(r.got === r.exp || (r.exp && r.got && require('./teamNameMatch').normName(r.got) === require('./teamNameMatch').normName(r.exp))) ? 'OK ' : r.got == null ? 'MISS' : 'WRONG'} ${r.n.padEnd(28)} -> ${String(r.got).padEnd(26)} ${r.how}   (want ${r.exp})`);
  console.log(out.join('\n'));
});
