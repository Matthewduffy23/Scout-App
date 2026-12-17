// QuickCard v69 - Heat-style pitch option (Player Pager pitch + heatmap upload); Team Context follows selected season.
import React, { useState, useMemo } from 'react';
import { scoreLabel, formatFoot, formatMV, GBE_LEAGUE_BANDS, METRIC_DISPLAY, seasonXgXa, defaultSeasonLeague, seasonDetailExact, CURRENT_SEASON, seasonBucketMatch, hasMetrics, leagueShortCode, seasonTeamContext, SCORE_TIERS } from './constants';
import { useIsMobile, deliverPng, preloadCardImages, withExportTimeout, showExportError } from './utils';
import { leagueDisplayName as sharedLeagueDisplayName } from './cardAssets';

// Player photo naming lives in photoName.js — a character-for-character port of
// download_photos.py's safe_filename(), the function that actually names the files
// on disk. The local slugN()/photoUrl() that used to sit here disagreed with disk
// for 2,562 players (single-token names, multi-word surnames, transliteration).
import { photoUrl } from './photoName';
import { physicalFor, PHYSICAL_METRICS, gradeColor, gradeWord, buildLivePool, liveGradeAndArchetype, livePercentileRows, benchmarkLabel, seasonBracket } from './physicalConfig';
import { PHYSICAL_METRIC_LABEL } from './CustomScatter';
import { radarRowsSvg } from './TeamReport';

// ─── Shared constants ──────────────────────────────────────────────────────
const CREST_BASE = 'https://raw.githubusercontent.com/Matthewduffy23/scouting-photos/main/crests/';
const TEAM_FOTMOB_MAP={"1860 München":"9753","1860 munchen":"9753","2 de Mayo":"49688","2 de mayo":"49688","ABB":"1297346","ADO Den Haag":"10217","ADT":"1104719","AEK Athens":"8563","AEK Larnaca":"7797","AEL":"2134","AF Elbasani":"10038","AFC Telford United":"6315","AFC Totton":"275027","AFC Wimbledon":"158319","AGF":"8071","AIK":"8349","APOEL":"8621","AS Soliman":"852755","AVS":"1889","AZ":"10229","AZ II":"681217","AaB":"8470","Aalesund":"8404","Aarau":"9930","Aarhus Fremad":"8109","Aberdeen":"8485","Academia Puerto Cabello":"657277","Academico Viseu":"1786","Accrington Stanley":"8671","Adana Demirspor":"1926","Adelaide United":"8008","Admira":"10053","Afturelding":"163251","Airdrieonians":"8176","Ajax":"8593","Ajax II":"163363","Akhmat Grozny":"8708","Akritas":"184615","Akron Togliatti":"1068364","Aktobe":"8000","Al Ahli":"2530","Al Akhdoud":"582759","Al Ettifaq":"101915","Al Fateh":"177356","Al Feiha":"582749","Al Hazem":"101911","Al Hilal":"2529","Al Ittihad":"8577","Al Khaleej":"550433","Al Kholood":"1523706","Al Najma":"1523707","Al Nassr":"101918","Al Qadisiyah":"101919","Al Riyadh":"582739","Al Shabab":"101916","Al Taawon":"205686","Alajuelense":"6335","Alanyaspor":"4678","Albacete":"8393","AlbinoLeffe":"9832","Albirex Niigata":"4425","Alcione Milano":"655295","Alcorcón":"161750","Aldershot Town":"8465","Alemannia Aachen":"8396","Alfreton Town":"6258","Algeciras":"7811","Alianza":"193029","Alianza Atlético":"4410","Alianza Lima":"6398","Alianza Universidad":"314221","Almere City":"4116","Almería":"9865","Altrincham":"9915","Aluminij":"1862","Alverca":"9780","Always Ready":"805913","AmaZulu":"102100","Amazonas":"1340094","Amed SK":"96498","Amiens SC":"8587","Amstetten":"8326","América":"6576","América Mineiro":"1757","América de Cali":"10280","Anderlecht":"8635","Anderlecht II":"1378461","Angers SCO":"8121","Ankara Keçiörengücü":"8387","Annecy":"293352","Anorthosis":"6243","Ansan Greeners":"821875","Antalyaspor":"1931","Antequera":"161849","Antwerp":"9988","Anyang":"429440","Anzoátegui FC":"1349498","Apollon":"8003","Ararat":"866109","Araz":"485832","Arbroath":"8280","Arda":"944173","Arenas Club":"189631","Arenteiro":"1314965","Arezzo":"9849","Argeș":"9732","Ariana":"1331261","Aris":"2136","Arka Gdynia":"8322","Arlanda":"841094","Arminia Bielefeld":"9912","Arouca":"158085","Arsenal":"9825","Arsenal U18":"950214","Arsenal U19":"950214","Arsenal U21":"950214","Artis Brno":"106189","Arzignano Valchiampo":"583958","Ascoli":"8522","Ashdod":"6203","Assyriska":"10225","Astana":"166865","Asteras Tripolis":"80654","Aston Villa":"10252","Aston Villa U16":"1070261","Aston Villa U18":"1070261","Aston Villa U19":"1070261","Aston Villa U21":"1070261","Astoria Walldorf":"94938","Atalanta":"8524","Atalanta U23":"1524591","Athletic Bilbao":"8315","Athletic Club":"1221604","Athletico Paranaense":"10273","Athlone Town":"2378","Atlanta United":"773958","Atlanta United II":"915806","Atlas":"6577","Atlético Bucaramanga":"4401","Atlético GO":"165545","Atlético Grau":"920789","Atlético Madrid":"9906","Atlético Madrid B":"161759","Atlético Mineiro":"10272","Atlético Nacional":"6368","Atlético Sanluqueño":"189730","Atlético Tembetary":"1299349","Atlético de San Luis":"6358","Atromitos":"10187","Atyrau":"2349","Aubagne":"293443","Aucas":"6608","Auckland FC":"1642068","Audace Cerignola":"867620","Audax Italiano":"4058","Augsburg":"8406","Aurora":"49720","Austin FC":"1218886","Austin FC II":"1451870","Austria Klagenfurt":"10009","Austria Lustenau":"9982","Austria Salzburg":"206091","Austria Wien":"10011","Austria Wien II":"10248","Auxerre":"8583","Avaí":"104822","Avellino":"6722","Avispa Fukuoka":"8270","Ayacucho":"165147","Ayr United":"9913","AŠK Bravo":"856680","B.93":"8453","BB Erzurumspor":"281467","BFC Daugavpils":"197864","BKMA":"1078402","Bahia":"7877","Bahlinger SC":"2393","Bala Town":"175654","Balingen":"145498","Ballymena United":"4063","Baltika":"49694","Bandırmaspor":"162975","Banfield":"10087","Banga":"169157","Bangor":"77755","Baník Ostrava":"6362","Baník Ostrava II":"1154238","Barakaldo":"7734","Barcelona":"8634","Bari":"9976","Barnet":"8175","Barnsley":"8283","Barockstadt Fulda-Lehnerz":"465626","Barrow":"6350","Barry Town United":"1603","Basel":"9931","Bastia":"7794","Bath City":"6095","Bayer Leverkusen":"8178","Bayern Alzenau":"95039","Bayern München":"9823","Bačka Topola":"676140","Bedford Town":"8717","Beerschot VA":"583877","Beijing Guoan":"4177","Beitar Jerusalem":"8173","Bellinzona":"6493","Ben Guerdane":"316413","Benevento":"6266","Benfica":"9772","Benfica II":"338302","Beroe":"10126","Betis Deportivo":"161780","Beşiktaş":"10188","Binacional":"916336","Birmingham City":"8658","Birmingham City U18":"1796111","Birmingham City U21":"1796111","Blackburn Rovers":"8655","Blackburn Rovers U18":"773685","Blackburn Rovers U21":"773685","Blackpool":"8483","Blau-Weiß Linz":"2433","Blaublitz Akita":"194015","Blooming":"49678","Bnei Sakhnin":"8718","Bnei Yehuda":"2215","Boca Juniors":"10077","Bochum":"9911","Bochum II":"8200","Bodrumspor":"658811","Bodø / Glimt":"8402","Bohemians":"4594","Bohemians 1905":"1670","Bologna":"9857","Bolton Wanderers":"8559","Boluspor":"4675","Bolívar":"5983","Bonner SC":"95047","Borac Banja Luka":"10116","Boreham Wood":"2488","Borussia Dortmund":"9789","Borussia Dortmund II":"8395","Borussia M'gladbach":"9788","Borussia M'gladbach II":"8278","Boston River":"188313","Boston United":"8646","Botafogo":"8517","Botafogo SP":"8355","Botev Plovdiv":"10131","Botev Vratsa":"187880","Botoşani":"188191","Boulogne":"4170","Bourg-en-Bresse":"6246","Bournemouth":"8678","Boyacá Chicó":"6255","Bra":"474518","Brackley Town":"158321","Bradford City":"8484","Brage":"6690","Braintree Town":"5763","Brann":"8468","Brattvåg":"47403","Bray Wanderers":"1629","Bregenz":"80619","Breidablik":"8332","Brentford":"9937","Brescia":"189481","Brest":"8521","Brighton":"10204","Brighton U18":"773678","Brighton U21":"773678","Brisbane Roar":"8118","Bristol City":"8427","Bristol Rovers":"10104","Briton Ferry":"560955","Bromley":"45729","Brommapojkarna":"8501","Bryne":"8531","Brøndby":"8595","Bucheon 1995":"429441","Burgos":"7876","Burnley":"8191","Burnley U18":"1796112","Burnley U21":"1796112","Burton Albion":"9792","Busan I'Park":"6092","Buxton":"161824","Bylis Ballsh":"10026","CA Bizertin":"102107","CF Montréal":"161195","CFR Cluj":"9731","CODM Meknès":"102032","CRB":"104821","CS Sfaxien":"102106","CSF Bălți":"8012","CSKA 1948 Sofia":"10144","CSKA Moskva":"9760","CSKA Sofia":"10144","Cacereño":"7809","Caen":"7819","Caernarfon Town":"2198","Cagliari":"8529","Cambridge United":"9834","Cambuur":"7788","Campobasso":"212658","Carabobo":"49681","Caracas":"7850","Cardiff City":"8344","Cardiff MU":"560953","Carlisle United":"10196","Carolina Core":"1610955","Carpi":"208931","Carrarese":"6488","Carrick Rangers":"187969","Cartagena":"8554","Cartaginés":"49732","Casa Pia AC":"212821","Casarano":"6460","Casertana":"277990","Castellón":"10279","Catania":"8530","Catanzaro":"10168","Cavese":"6063","Ceará":"172341","Celje":"4622","Celta Fortuna":"161743","Celta de Vigo":"9910","Celtic":"9925","Central Coast Mariners":"8164","Cercle Brugge":"9984","Cerezo Osaka":"4692","Cerro":"1836","Cerro Largo":"148967","Cerro Porteño":"6295","Cesena":"584022","Ceuta":"357259","Changchun Yatai":"6401","Chapecoense":"197693","Charleroi":"9986","Charlotte FC":"1323940","Charlton Athletic":"8451","Chattanooga":"521005","Chaves":"9774","Chelmsford City":"45724","Chelsea":"8455","Chelsea U18":"773652","Chelsea U19":"773652","Chelsea U21":"773652","Cheltenham Town":"8680","Chengdu Rongcheng":"737052","Cheonan City":"187960","Cherno More":"10141","Chesham United":"207145","Chester":"9797","Chesterfield":"9786","Chicago Fire":"6397","Chicago Fire II":"1348118","Chippa United":"316438","Chippenham Town":"7962","Chorley":"274599","Chrudim":"279088","Chungbuk Cheongju":"833651","Chungnam Asan":"429442","Châteauroux":"9854","Cienciano":"1845","Cincinnati":"722265","Cincinnati II":"1348109","Cittadella":"6485","Clermont":"8311","Cliftonville":"1703","Club Africain":"102102","Club Brugge":"8342","Club Brugge II":"1173026","Club Tijuana":"162418","Cobh Ramblers":"2383","Cobresal":"4055","Colchester United":"8416","Coleraine":"2202","Colo Colo":"7815","Colorado Rapids":"8314","Colorado Rapids II":"1348103","Columbus Crew":"6001","Columbus Crew II":"1348126","Colwyn Bay":"207869","Comerciantes Unidos":"536945","Como":"10171","Concarneau":"47207","Connah's Quay":"2193","Consadole Sapporo":"112688","Coquimbo Unido":"4062","Corinthians":"9808","Coritiba":"9767","Cork City":"2201","Cosenza":"6456","Coventry City":"8669","Cracovia Kraków":"2186","Crawley Town":"8647","Cremonese":"7801","Crewe Alexandra":"9784","Criciúma":"7729","Crotone":"9884","Crown Legacy FC":"1451868","Crusaders":"1937","Cruz Azul":"6578","Cruzeiro":"9781","Crvena Zvezda":"8687","Crystal Palace":"9826","Crystal Palace U18":"1267874","Crystal Palace U21":"1267874","Csikszereda Miercurea Ciuc":"583690","Cuiabá":"197815","Cultural Leonesa":"1753","Curzon Ashton":"158390","Cusco":"305171","Cádiz":"8385","Córdoba":"7869","DAC":"103598","DC United":"6602","Dacia-Buiucani":"188151","Daegu":"133897","Daejeon Citizen":"133900","Dagenham & Redbridge":"8009","Dainava":"254228","Dalian Young Boy":"1477043","Dallas":"6399","Danubio":"8562","Darlington 1883":"8598","Darmstadt 98":"8262","Dartford":"161813","De Graafschap":"8526","Debrecen":"8369","Defensa y Justicia":"161730","Defensor Sporting":"7796","Degerfors":"6544","Delfin":"519457","Den Bosch":"9835","Dender":"7947","Deportes Iquique":"162904","Deportes Limache":"584840","Deportivo Alavés":"9866","Deportivo Cali":"6387","Deportivo Cuenca":"4144","Deportivo Garcilaso":"920788","Deportivo La Coruña":"9783","Deportivo La Guaira":"176496","Deportivo Pasto":"4405","Deportivo Pereira":"4404","Deportivo Recoleta":"1427854","Deportivo Saprissa":"6607","Deportivo Táchira":"1896","Derby County":"10170","Derby County U18":"773680","Derby County U21":"773680","Derry City":"8338","Dhamk":"582823","Difaâ El Jadida":"102033","Dijon":"9836","Dila":"2217","Dinamo Batumi":"6193","Dinamo Bucureşti":"10271","Dinamo City":"10027","Dinamo Moskva":"9763","Dinamo Tbilisi":"7755","Dinamo Zagreb":"10156","Diósgyőr":"2476","Djurgården":"9802","Dobrudzha 1919":"10140","Dolomiti Bellunesi":"1295924","Domžale":"8154","Doncaster Rovers":"9903","Dordrecht":"6631","Dorking Wanderers":"580438","Dover Athletic":"4454","Drogheda United":"8339","Dukla Praha":"88657","Dundalk":"1853","Dundee":"8284","Dundee United":"9938","Dunfermline Athletic":"8457","Dungannon Swifts":"4615","Dunkerque":"47214","Durban City":"149599","Dynamo Dresden":"8480","Dynamo Kyiv":"8688","Dynamo Makhachkala":"1068353","Džiugas Telšiai":"624858","ES Tunis":"8153","Eastbourne Borough":"6627","Eastleigh":"161803","Ebbsfleet United":"9794","Egersund":"4722","Egnatia Rrogozhinë":"10039","Ehime":"162198","Eibar":"8372","Eindhoven":"6416","Eintracht Braunschweig":"9776","Eintracht Frankfurt":"9810","Eintracht Trier":"7774","El Nacional":"6612","Elche":"10268","Eldense":"8288","Elfsborg":"8014","Elversberg":"8232","Emelec":"1850","Emmen":"6660","Empoli":"8534","Energie Cottbus":"8398","Enfield Town":"282365","Enköping":"8425","Enosis":"4126","Envigado":"4402","Epitsentr Kamyanets-Podilskyi":"1395678","Erzgebirge Aue":"8319","Esbjerg":"8285","Esenler Erokspor":"863838","Eskilsminne":"303470","Eskilstuna":"6238","Espanyol":"8558","Estoril":"7842","Estrela Amadora":"1074320","Estudiantes":"10094","Estudiantes de Mérida":"93061","Ethnikos Achnas":"8334","Etoile du Sahel":"6366","Eupen":"6351","Europa":"189639","Everton":"8668","Everton U14":"773653","Everton U18":"773653","Everton U21":"773653","Excelsior":"10218","Exeter City":"9833","Eyüpspor":"4681","FAR Rabat":"102035","FC Andorra":"494050","FC Bocholt":"557692","FC Košice":"969268","FCS Bucureşti":"9723","FH":"8151","FK Auda":"2106","FK Liepāja":"8016","FK Metta":"197869","FK Tukums 2000/Telms":"197870","FS Jelgava":"192962","FSV Frankfurt":"88885","FUS Rabat":"102036","Fagiano Okayama":"164739","Falkenberg":"6545","Falkirk":"8596","Famalicão":"1634","Farense":"6004","Farnborough":"7954","Farul Constanţa":"210132","Fatih Karagümrük":"2088","Feirense":"4064","Felgueiras 1932":"474326","Fenerbahçe":"8695","Ferencváros":"8222","Ferroviária":"581832","Feyenoord":"10235","Finn Harps":"1627","Fiorentina":"8535","First Vienna":"2030","Flamengo":"9770","Flamurtari Vlorë":"10030","Fleetwood Town":"45723","Fleury 91 FC":"238687","Flint Town United":"316297","Flora":"8155","Floridsdorfer AC":"8274","Fluminense":"9863","Foggia":"6466","Forest Green Rovers":"9828","Forlì":"6071","Fortaleza":"8287","Fortuna Düsseldorf":"8194","Fortuna Düsseldorf II":"95052","Fortuna Köln":"7786","Fortuna Sittard":"6422","Fram":"6291","Francs Borains":"96953","Fredericia":"8454","Fredrikstad":"8417","Freiburg":"8358","Freiburg II":"6594","Frosinone":"9891","Fujieda MYFC":"305776","Fulham":"9879","Fulham U18":"860801","Fulham U21":"860801","Fylde":"282396","GAIS":"8297","GIANA Erminio":"568741","GIF Sundsvall":"8359","Gabès":"206148","Gagra":"154186","Galatasaray":"8637","Galway United":"520517","Gamba Osaka":"6582","Gangwon":"164734","Gareji":"1230631","Gateshead":"6189","Gaziantep":"4081","Gefle":"7997","General Caballero JLM":"1055181","Genk":"9987","Genk II":"1378463","Genoa":"10233","Gent":"9991","Gent II":"1379188","Gençlerbirliği":"7800","Getafe":"8305","Gil Vicente":"9764","Gillingham":"10173","Gimcheon Sangmu":"133901","Gimnàstic Tarragona":"8400","Gimpo Citizen":"833649","Girona":"7732","Giugliano":"6040","Glenavon":"1956","Glentoran":"2203","Gnistan":"2361","Go Ahead Eagles":"6433","Goiás":"9862","Golden Arrows":"102097","Gorica":"206560","Granada":"7878","Grasshopper":"9956","Grazer AK":"10012","Greenock Morton":"8648","Grenoble":"9855","Greuther Fürth":"8357","Grimsby Town":"10005","Grobiņa":"662738","Groningen":"8674","Grorud":"4201","Grêmio":"9769","Grêmio Novorizontino":"581838","Guabirá":"114830","Guadalajara":"7807","Guadalupe":"855904","Gualberto Villarroel SJ":"1504770","Guaraní":"1893","Gubbio":"6061","Guidonia Montecelio":"1667898","Guingamp":"9747","Gwangju":"245905","Gyeongnam":"133899","Győri ETO":"5755","Górnik Zabrze":"8020","Göztepe":"1925","Gütersloh":"6200","HB Køge":"8289","HJK":"9861","Hajduk Split":"10154","Haka":"7870","Halifax Town":"10195","Halmstad":"8310","HamKam":"8448","Hamburger SV":"9790","Hammarby":"8248","Hammarby Talang":"4438","Hampton & Richmond":"105552","Haninge":"628812","Hannover 96":"9904","Hansa Rostock":"8294","Hanácká":"2404","Hapoel Acre":"426452","Hapoel Afula":"426452","Hapoel Be'er Sheva":"9754","Hapoel Hadera":"857444","Hapoel Haifa":"8301","Hapoel Jerusalem":"459591","Hapoel Kfar Saba":"6280","Hapoel Kfar Shalem":"1177310","Hapoel Nof HaGalil":"4125","Hapoel Petah Tikva":"9755","Hapoel Raanana":"2096","Hapoel Ramat Gan":"89753","Hapoel Rishon LeZion":"1831","Hapoel Tel Aviv":"10181","Harju JK":"673053","Harrogate Town":"7946","Hartberg":"10056","Hartlepool United":"8488","Hassania Agadir":"102037","Hatayspor":"95749","Haugesund":"8512","Havelse":"89338","Haverfordwest County":"2194","Hearts":"9860","Hebburn Town":"292923","Hednesford Town":"9923","Heerenveen":"10228","Hegelmann Litauen":"736555","Heidenheim":"94937","Hellas Verona":"9876","Helmond Sport":"6417","Helsingborg":"9859","Hemel Hempstead Town":"161831","Henan":"51442","Heracles":"9791","Herediano":"49726","Hereford FC":"799249","Hermannstadt":"864269","Hertha BSC":"8177","Hessen Kassel":"8253","Hibernian":"10251","Hillerød":"9940","Hobro":"9950","Hoffenheim":"8226","Hoffenheim II":"94940","Holstein Kiel":"8150","Homburg":"1734","Hornchurch":"4047","Horsens":"9814","Horsham":"105554","Houston Dynamo":"8259","Houston Dynamo II":"1348104","Hradec Králové":"1712","Huachipato":"4056","Huddersfield Town":"9796","Huesca":"96925","Huntsville City":"1445755","Huracán":"10081","Husqvarna":"6119","Hvidovre":"10240","Hwaseong":"739800","Hyde United":"161802","Häcken":"8428","Hässleholms IF":"418688","Hércules":"10278","Hødd":"7937","IFK Göteborg":"9893","IFK Norrköping":"8449","IFK Skövde":"610365","IMT Novi Beograd":"568569","Iberia 1999":"480291","Ibiza":"1123073","Ilves":"162146","Imabari":"820969","Incheon United":"133895","Independiente":"10078","Independiente Petrolero":"958325","Independiente del Valle":"192875","Ingolstadt":"8234","Inter Miami":"960720","Inter Miami II":"1348111","Inter Turku":"6550","Internacional":"8702","Internazionale":"8636","Internazionale II":"1790497","Ipswich Town":"9902","Ipswich Town U18":"1796115","Ipswich Town U21":"1796115","Ironi Kiryat Shmona":"2095","Ironi Modi'in":"1691612","Ironi Tiberias":"543580","Istra 1961":"6038","Ittihad Tanger":"316657","Iwaki":"860934","Iğdır FK":"1281818","JEF United":"9756","Jablonec":"7758","Jagiellonia Białystok":"1957","Jahn Regensburg":"7789","Jaro":"8473","Javor Ivanjica":"2391","Jeju SK":"133898","Jeonbuk Motors":"46038","Jeonnam Dragons":"109377","Jeunesse Sportive Omrane":"1669235","Juan Pablo II College":"1573153","Junior":"2254","Juve Stabia":"6106","Juventud":"9883","Juventud Torremolinos":"371716","Juventude":"10274","Juventus":"9885","Juventus Next Gen":"956184","Juárez":"649424","Jönköpings Södra":"8510","Júbilo Iwata":"8065","KA":"2165","KFUM":"2305","KR":"8130","KTP":"6701","Kairat":"8037","Kairouan":"177179","Kaisar":"2125","Kaiserslautern":"8350","Kaizer Chiefs":"6279","Kalmar":"9892","Kapaz":"4150","Kapfenberger SV":"9979","Karlberg":"303472","Karlsruher SC":"8295","Karlstad":"627694","Karpaty":"8691","Karvan":"8045","Karviná":"143833","Kashima Antlers":"4397","Kashiwa Reysol":"8699","Kasımpaşa":"4685","Kataller Toyama":"164737","Katowice":"4023","Kauno Žalgiris":"439132","Kawasaki Frontale":"6304","Kawkab Marrakech":"102042","Kayserispor":"10182","Kazincbarcika":"2280","Kerry":"1426348","Kfar Kasem":"752833","Khemis Zemamra":"950070","Kickers Offenbach":"8407","Kidderminster Harriers":"10284","Kifissia":"488099","Kilmarnock":"8597","King's Lynn Town":"45731","Kiryat Yam":"1691614","Kocaelispor":"1569","Kolding IF":"6308","Kolkheti Poti":"2218","Kolos Kovalivka":"599924","Komárno":"611956","Kongsvinger":"8179","Konyaspor":"8622","Koper":"5772","Korona Kielce":"8245","Kortrijk":"8571","Krasnodar":"168719","Kristiansund":"8605","Krylya Sovetov":"8709","Kryvbas KR":"558259","KuPS":"1693","Kudrivka":"1763072","Kuressaare":"4146","Kyoto Sanga":"8542","Kyzyl-Zhar":"2120","Köln":"8722","Köln II":"8459","København":"8391","LASK":"9977","LDU Quito":"6721","LNZ Cherkasy":"2143","La Equidad":"47240","La Louvière":"1218969","La Serena":"1891","Landskrona":"8511","Lanús":"10082","Larissa":"8120","Larne":"2206","Las Palmas":"8306","Latina":"212660","Lausanne Sport":"7730","Laval":"7853","Lazio":"8543","Le Havre":"9746","Le Mans":"8682","Le Puy F.43 Auvergne":"293257","Leamington":"5764","Lecce":"9888","Lecco":"6512","Lech Poznań":"2182","Lechia Gdańsk":"8030","Leeds United":"8463","Leeds United U17":"1177187","Leeds United U18":"1177187","Leeds United U21":"1177187","Leganés":"7854","Legia Warszawa":"8673","Leicester City":"8197","Leicester City U18":"773642","Leicester City U21":"773642","Leixões":"6421","Lens":"8588","Levadia":"1588","Levadiakos":"4493","Levante":"8581","Levski Sofia":"8632","Leyton Orient":"8351","León":"1841","Libertad":"1345405","Liefering":"1915","Lierse Kempenzonen":"465631","Lille":"8639","Lillestrøm":"8476","Lincoln City":"8430","Linfield":"7971","Liverpool":"8650","Liverpool U17":"1070259","Liverpool U18":"1070259","Liverpool U19":"1070259","Liverpool U21":"1070259","Livingston":"8282","Livorno":"8537","Liège":"6363","Ljungskile":"8500","Llanelli Town":"8341","Llaneros":"348397","Lokeren-Temse":"213307","Lokomotiv Moskva":"8710","Lokomotiv Plovdiv":"10129","Lokomotiv Sofia 1929":"10128","Lokomotiva Zagreb":"175388","Lommel SK":"6702","Longford Town":"4569","Lorient":"8689","Los Angeles FC":"867280","Los Angeles Galaxy":"6637","Los Angeles II":"1451871","Los Chankas":"741328","Ludogorets":"210173","Lugano":"7896","Lugo":"8206","Lumezzane":"6452","Lund":"6174","Lusitania FC Lourosa":"188154","Luton Town":"8346","Luzern":"10199","Lyn":"10224","Lyngby":"9907","MSV Duisburg":"8293","MTK":"7778","MVV":"9838","Macarthur":"1209973","Macará":"6609","Maccabi Bnei Raina":"1121750","Maccabi Haifa":"10185","Maccabi Herzliya":"2097","Maccabi Kabilio Jaffa":"196257","Maccabi Netanya":"1832","Maccabi Petah Tikva":"9755","Maccabi Tel Aviv":"7855","Macclesfield Town":"8599","Machida Zelvia":"194011","Magdeburg":"8188","Magesi":"429859","Maghreb Fès":"102043","Maidenhead United":"45725","Maidstone United":"8131","Mainz 05":"9905","Mainz 05 II":"8397","Mallorca":"8661","Malmö FF":"10237","Mamelodi Sundowns":"4530","Manchester City":"8456","Manchester City U18":"860800","Manchester City U19":"860800","Manchester City U21":"860800","Manchester United":"10260","Manchester United U18":"1070257","Manchester United U21":"1070257","Manisa F.K.":"658812","Mansfield Town":"9818","Manta":"162922","Mantova":"9889","Marbella":"161781","Maribor":"8340","Mariehamn":"6634","Marine":"161816","Marsa":"102105","Marumo Gallants":"352390","Marítimo":"10212","Mazatlán":"1170234","Mechelen":"8203","Medellín":"2528","Meizhou Hakka":"585808","Melbourne City":"203576","Melbourne Victory":"6230","Melgar":"4417","Merthyr Town":"5762","Metalist 1925 Kharkiv":"949030","Metaloglobus":"404509","Metropolitanos":"365280","Metz":"8550","Middelfart":"9969","Middlesbrough":"8549","Middlesbrough U18":"773660","Middlesbrough U21":"773660","Midtjylland":"8113","Milan":"8564","Millonarios":"4403","Millwall":"10004","Milsami":"175682","Milton Keynes Dons":"8645","Minnesota United":"207242","Minnesota United II":"1348105","Miramar Misiones":"4424","Mirandés":"4032","Mirassol":"163782","Mito Hollyhock":"162195","Mjällby":"8127","Mjøndalen":"6541","Mladost Lučani":"1739","Mladá Boleslav":"10180","Modena":"9887","Molde":"9917","Monaco":"9829","Monagas":"49683","Monastir":"102109","Monopoli":"189506","Montana":"46475","Montedio Yamagata":"164720","Monterrey":"7849","Montpellier":"10249","Monza":"6504","Morecambe":"8489","Moreirense":"8348","Moss":"8405","Motherwell":"9927","Motor Lublin":"89466","Municipal Liberia":"210220","Mura":"2172","Mushuc Runa":"304929","Málaga":"9864","Mérida AD":"8317","Métlaoui":"405958","NAC Breda":"9761","NEC":"8464","NEOM":"1699505","Nacional":"10214","Nacional Asunción":"49689","Nacional Potosí":"164353","Nagoya Grampus":"8006","Nancy":"8481","Nantes":"9830","Napoli":"9875","Napredak Kruševac":"6050","Nashville SC":"915807","Necaxa":"1842","Neftchi":"4617","Neuchâtel Xamax":"7955","New England":"6580","New England II":"1121686","New York City":"546238","New York City II":"1348108","New York RB":"6514","New York RB II":"614318","Newcastle Jets":"6454","Newcastle United":"10261","Newcastle United U18":"860798","Newcastle United U19":"860798","Newcastle United U21":"860798","Newport County":"10262","Nice":"9831","Nieciecza":"177361","Nizhny Novgorod":"657508","Noah":"866111","Nordsjælland":"10202","Norrby":"2014","North Texas":"1004921","Northampton Town":"8651","Norwich City":"9850","Norwich City U18":"773658","Norwich City U21":"773658","Nottingham Forest":"10203","Nottingham Forest U14":"1389162","Nottingham Forest U18":"1389162","Nottingham Forest U21":"1389162","Notts County":"9819","Novara":"6269","Novi Pazar":"187854","Nyíregyháza Spartacus":"2035","Nõmme Kalju":"112484","Nürnberg":"8165","O'Higgins":"6296","OB":"8414","OFI":"7753","OFK Beograd":"8692","OH Leuven":"1773","Obolon":"583129","Oddevold":"6160","Odds":"7988","Oita Trinita":"4427","Okzhetpes":"2128","Oldham Athletic":"9785","Oleksandria":"6072","Olimpia":"6619","Olimpija":"7872","Olympiacos Piraeus":"8638","Olympic":"241064","Olympic Charleroi":"4137","Olympic Safi":"102047","Olympique Béja":"102104","Olympique Dcheïra":"570487","Olympique Lyonnais":"9748","Olympique Marseille":"8592","Omonia Aradippou":"8044","Omonia Nicosia":"8044","Once Caldas":"6024","Opava":"1713","Operário PR":"197429","Orbit College":"915983","Ordabasy":"2127","Orenburg":"132286","Orense":"1014174","Oriente Petrolero":"1844","Orlando City":"267810","Orlando City B":"722266","Orlando Pirates":"7866","Orléans":"47211","Osasuna":"8371","Osasuna Promesas":"161778","Osijek":"10157","Oskarshamns AIK":"2015","Osnabrück":"9775","Ospitaletto":"6494","Oulu":"4449","Ourense CF":"7859","Oxford City":"161836","Oxford United":"8653","Oţelul":"9736","PAOK":"8619","PEC Zwolle":"6413","PSG":"9847","PSV":"8640","PSV II":"455494","Pachuca":"7848","Paderborn":"8460","Paderborn II":"657648","Padova":"583944","Pafos":"2137","Paide":"163540","Paksi FC":"7986","Palermo":"8540","Palestino":"6455","Palmeiras":"10283","Panathinaikos":"10200","Panetolikos FC":"162386","Panevėžys":"479143","Panserraikos":"104814","Pardubice":"2406","Paris":"6379","Paris 13 Atletico":"238671","Parma":"10167","Partick Thistle":"8426","Partizan":"7998","Partizani Tirana":"10028","Patro Eisden":"274583","Pau":"6355","Paysandu":"6546","Paços de Ferreira":"6403","Penafiel":"6547","Pendikspor":"95745","Penybont":"474592","Pergolettese":"474521","Perth Glory":"7961","Perugia":"8685","Pescara":"9878","Peterborough Sports":"674289","Peterborough United":"8677","Petrocub":"561981","Petrolul 52":"188187","Peñarol":"8450","Philadelphia Union":"191716","Philadelphia Union II":"722264","Pianese":"584069","Piast Gliwice":"8028","Picerno":"674807","Pineto":"770928","Pisa":"6479","Plaza Colonia":"4669","Plymouth Argyle":"8401","Podbrezová":"2437","Pogoń Szczecin":"8023","Pohang Steelers":"109373","Polissya":"1181312","Politehnica UTM":"1771526","Polokwane City":"149600","Ponferradina":"8005","Pontedera":"145016","Pontevedra":"7862","Port Vale":"9799","Portadown":"7984","Portimonense":"9765","Portland Timbers":"307690","Portland Timbers II":"614322","Porto":"9773","Porto II":"338304","Portsmouth":"8462","Portuguesa":"49682","Posušje":"10111","Potenza":"6099","Prescot Cables":"161828","Preston North End":"8411","Preußen Münster":"8171","Primorje":"2171","Pro Patria":"6498","Pro Vercelli":"189486","Progreso":"1838","Prostějov":"358094","Puebla":"7847","Pumas UNAM":"1946","Puntarenas":"9935","Puskás FC":"355346","Pyunik":"6345","Pärnu JK Vaprus":"828265","Pérez Zeledón":"49730","Příbram":"1672","Qabala":"8076","Qarabag":"7981","Qingdao Hainiu":"4183","Qingdao West Coast":"1283248","Queen's Park":"8235","Queens Park Rangers":"10172","Querétaro":"1943","Quevilly Rouen":"2517","RB Leipzig":"178475","RB Omiya Ardija":"4398","RFC Seraing":"149408","RFS":"248871","RKC Waalwijk":"10219","RSB Berkane":"316652","RWD Molenbeek":"9992","Racing":"6043","Racing Club":"10080","Racing Ferrol":"8474","Racing Santander":"8696","Radcliffe FC":"282390","Radnik Bijeljina":"10124","Radnik Surdulica":"463461","Radnički Kragujevac":"1675","Radnički Niš":"6410","Radomiak Radom":"5769","Radomlje":"272871","Raith Rovers":"10250","Raja Casablanca":"102049","Raków Częstochowa":"4024","Randers":"8410","Rangers":"8548","Ranheim":"6563","Rapid Bucureşti":"9738","Rapid Wien":"10015","Rapid Wien II":"1952","Rapperswil-Jona":"185504","Raufoss":"9812","Ravenna":"8545","Rayo Vallecano":"8370","Rayo Zuliano":"1267963","Reading":"9798","Reading U18":"773686","Reading U21":"773686","Real Avilés":"189594","Real Betis":"8603","Real Madrid":"8633","Real Madrid Castilla":"189680","Real Monarchs":"614324","Real Murcia":"8392","Real Oruro":"1504766","Real Oviedo":"8670","Real Salt Lake":"6606","Real Sociedad":"8560","Real Sociedad B":"161744","Real Tomayapo":"1074622","Real Valladolid":"10281","Real Zaragoza":"8394","Red Bull Bragantino":"109705","Red Star":"6390","Reggiana":"6500","Reims":"9837","Remo":"1626","Renate":"177522","Rennes":"9851","Renofa Yamaguchi":"614556","Rheindorf Altach":"10008","Richards Bay":"866690","Ried":"10017","Riga FC":"624924","Rijeka":"10162","Rimini":"9886","Rio Ave":"7841","Riteriai":"257518","River Plate":"10076","Rizespor":"2166","Roasso Kumamoto":"162196","Rochdale":"8493","Roda JC":"9803","Rodez":"4120","Roma":"8686","Rosario Central":"10084","Rosenborg":"8422","Rosengård":"6170","Ross County":"8649","Rostov":"8705","Rot-Weiss Essen":"8296","Rot-Weiß Oberhausen":"7782","Rotherham United":"8119","Rouen":"8582","Rubin Kazan'":"8683","Rudar Prijedor":"175797","Rukh Lviv":"859316","Ružomberok":"10186","Rödinghausen":"465376","SGV Freiberg":"94935","SJ Earthquakes":"6603","SJK":"162162","SK Beveren":"8475","SK Poltava":"1395689","SK Super Nova Salaspils":"981193","Saarbrücken":"8271","Sabadell":"4033","Sabah":"951893","Sagan Tosu":"162193","Saint-Étienne":"9853","Sakaryaspor":"4124","Salernitana":"6480","Salford City":"282326","Salisbury":"1114695","Salzburg":"10013","Sambenedettese":"8482","Samgurali":"316432","Sampdoria":"9882","Samsunspor":"9750","San Antonio Bulo Bulo":"1297060","San Carlos":"49728","San Diego":"1701119","San Lorenzo":"10083","Sandefjord":"8609","Sandhausen":"8086","Sandviken":"6241","Sanfrecce Hiroshima":"6224","Santa Clara":"1567","Santa Fe":"7818","Santos":"8514","Santos Laguna":"7857","Sarajevo":"10105","Sarpsborg 08":"8509","Sarıyer":"2090","Sassuolo":"7943","Scarborough Athletic":"580382","Schalke 04":"10189","Schalke 04 II":"8198","Schott Mainz":"555501","Schweinfurt":"7780","Scunthorpe United":"8412","Seattle Sounders":"130394","Sekhukhune United":"612014","Seongnam":"6614","Seoul":"92630","Seoul E-Land":"616212","Septemvri Sofia":"312976","Serik Belediyespor":"914196","Servette":"9777","Sevilla":"8302","Sevilla Atlético":"91431","Shakhtar Donetsk":"9728","Shamakhi FK":"2103","Shamrock Rovers":"4131","Shandong Taishan":"8623","Shanghai Port":"198616","Shanghai Shenhua":"6628","Sheffield United":"8657","Sheffield Wednesday":"10163","Shelbourne":"5751","Shenzhen Peng City":"930027","Sheriff":"9729","Shimizu S-Pulse":"4426","Shonan Bellmare":"6180","Shrewsbury Town":"9896","Sigma Olomouc":"6461","Silkeborg":"8415","Sint-Truiden":"9997","Sion":"10179","Siracusa":"674812","Sirius":"6694","Sivasspor":"6265","Siwelele Football Club":"102099","Skalica":"555292","Skeid":"8421","Skövde AIK":"6153","Slaven Belupo":"1581","Slavia Praha":"7787","Slavia Praha II":"7787","Slavia Sofia":"10134","Sligo Rovers":"6361","Sloga Doboj":"187928","Slough Town":"6432","Slovan Bratislava":"6019","Slovan Liberec":"10245","Slovácko":"2021","Sochaux":"9874","Sochi":"195601","Sogndal":"8616","Solihull Moors":"161801","Sollentuna":"111120","Sonnenhof Großaspach":"94941","Sorrento":"88998","South Shields":"865163","Southampton":"8466","Southampton U18":"773645","Southampton U21":"773645","Southend United":"8652","Southport":"10197","Sparta Praha":"10247","Sparta Praha II":"132215","Sparta Rotterdam":"8614","Spartak Moskva":"8643","Spartak Subotica":"176525","Spartak Trnava":"4662","Spartak Varna":"10145","Spartanii Selemet":"771910","Spennymoor Town":"557101","Spezia":"9881","Sport Boys":"4412","Sport Huancayo":"165148","Sport Recife":"6305","Sportfreunde Lotte":"95103","Sportfreunde Siegen":"9757","Sporting Braga":"10264","Sporting CP":"9768","Sporting CP II":"338301","Sporting Cristal":"1848","Sporting FC":"776638","Sporting Gijón":"9869","Sporting KC":"6604","Sporting KC II":"722268","Sportivo Ameliano":"1242560","Sportivo Luqueño":"49687","Sportivo Trinidense":"59844","St. Gallen":"10190","St. Johnstone":"8467","St. Louis City":"1427963","St. Louis City II":"1346404","St. Mirren":"9800","St. Patrick's Ath.":"1854","St. Pauli":"8152","St. Pölten":"1907","Stabæk":"9918","Stade Briochin":"685213","Stade Lausanne-Ouchy":"289334","Stade Nyonnais":"2442","Stade Tunisien":"102116","Standard Liège":"9985","Start":"9919","Steinbach":"557592","Stellenbosch FC":"207873","Stevenage":"10253","Stjarnan":"6343","Stockholm Inter":"1011931","Stockport County":"10007","Stocksund":"916701","Stoke City":"10194","Stoke City FC U15":"773650","Stoke City U18":"773650","Stoke City U21":"773650","Strasbourg":"9848","Stripfing":"611179","Strømsgodset":"8180","Sturm Graz":"10014","Sturm Graz II":"1921","Stuttgart":"10269","Stuttgart II":"8458","Stuttgarter Kickers":"8195","Sumqayıt":"213987","Sunderland":"8472","Sunderland U17":"773657","Sunderland U18":"773657","Sunderland U21":"773657","Sutton United":"158316","Suwon":"187951","Suwon Bluewings":"88517","Swansea City":"10003","Swindon Town":"9795","Sydney":"10164","São Paulo":"10277","Sønderjyske":"8487","Südtirol":"189475","Sūduva":"8337","TOP Oss":"7781","TS Galaxy FC":"953498","Tacoma Defiance":"614327","Talavera CF":"357239","Tallinna Kalev":"49578","Tamworth":"10254","Tarazona":"209196","Tartu Tammeka":"4147","Tatran Prešov":"8010","Team Altamura":"867623","Team Thoren":"191427","Telavi":"1168646","Telstar":"6414","Tenerife":"9867","Teplice":"4721","Ternana":"6457","Teruel":"190091","Teuta Durrës":"10037","The New Saints":"7852","The Strongest":"2527","The Town":"1348115","Thun":"10191","Tianjin Tigers":"4189","Tigres UANL":"8561","Tirana":"10029","Tobol":"7983","Tokushima Vortis":"162199","Tokyo":"4399","Tokyo Verdy":"6223","Tolima":"1894","Toluca":"6618","Tonbridge Angels":"161808","Tondela":"188163","Torino":"9804","Toronto":"56453","Toronto II":"614319","Torpedo Kutaisi":"2216","Torquay United":"10193","Torque":"395613","Torreense":"212820","Torres":"7856","Torslanda":"6162","Tottenham Hotspur":"8586","Tottenham Hotspur U18":"860802","Tottenham Hotspur U19":"860802","Tottenham Hotspur U21":"860802","Toulouse":"9941","Trabzonspor":"9752","Tranmere Rovers":"8313","Trans":"2252","Trapani":"208936","Treaty United":"1233534","Trelleborg":"8333","Trento":"6097","Trenčín":"6496","Triestina":"9872","Trollhättan":"6183","Tromsø":"8608","Troyes":"10242","Truro City":"177067","Turan Turkistan":"1234149","Turan-T":"4674","Twente":"8611","Táborsko":"157007","Técnico Universitario":"113054","UCD":"1578","UCV":"188213","UD Oliveirense":"1785","UTA Arad":"584663","UTC Cajamarca":"425692","UTS Rabat":"320835","Udinese":"8600","Ulm":"8201","Ulsan Hyundai":"133896","Ulytau":"1622701","Umeå":"8601","Union Berlin":"8149","Union Saint-Gilloise":"7978","Unionistas de Salamanca":"780591","Unirea Slobozia":"364411","United Nordic":"1144284","Universidad Católica":"6458","Universidad de Chile":"6310","Universitario":"4409","Universitario de Vinto":"879029","Universitatea Cluj":"89022","Universitatea Craiova":"480286","União de Leiria":"9771","Unión Española":"7843","Unión La Calera":"192435","Unión Magdalena":"4408","Urartu":"7979","Urawa Reds":"6244","Utrecht":"9908","Utrecht II":"278960","Utsikten":"73158","V-Varen Nagasaki":"194016","VPS":"6597","VVV Venlo":"9839","Vaduz":"9824","Valencia":"10267","Valenciennes":"9873","Valur":"8064","Vancouver Whitecaps":"307691","Vancouver Whitecaps II":"614326","Vanspor FK":"146408","Varaždin":"10165","Varbergs":"6692","Vasalund":"1967","Vasco da Gama":"10276","Vegalta Sendai":"162192","Vejle":"8231","Velbert":"2564","Velež":"10122","Venezia":"7881","Ventforet Kofu":"8539","Ventura County":"521005","Veres":"1175395","Verl":"7783","Versailles":"191111","Vestri":"750462","Viborg":"9939","Vicenza":"145007","Viking":"8478","Viktoria Köln":"276267","Viktoria Plzeň":"6033","Viktoria Žižkov":"6096","Vila Nova":"109706","Villarreal":"10205","Villarreal B":"161771","Villefranche":"161694","Vinotinto de Ecuador":"1446544","Virtus Entella":"208932","Virtus Verona":"474519","Vis Pesaro":"6049","Vissel Kobe":"4688","Vitesse":"8277","Vitória":"7733","Vitória Guimarães":"7844","Vizela":"4531","Vlašim":"175807","Vllaznia Shkodër":"10034","Vojvodina":"6406","Volendam":"6601","Volos NFC":"885256","Volta Redonda":"198135","Vora":"585403","Vukovar":"45228","Vysočina Jihlava":"1949","Várda SE":"465382","Värnamo":"6181","Västerås SK":"6194","Vålerenga":"8007","Vélez Sarsfield":"10079","Víkingur Reykjavík":"6017","WSG Swarovski Tirol":"1583","WSPG Wels":"946908","Waldhof Mannheim":"9743","Walsall":"10006","Wanderers":"7863","Waterford FC":"6042","Watford":"9817","Wealdstone":"161812","Wehen Wiesbaden":"8196","Wellington Phoenix":"78785","Werder Bremen":"8697","West Bromwich Albion":"8659","West Bromwich Albion U18":"773656","West Bromwich Albion U21":"773656","West Ham United":"8654","West Ham United U14":"773649","West Ham United U18":"773649","West Ham United U21":"773649","Westerlo":"10001","Western Sydney Wanderers":"323834","Weston-super-Mare":"6314","Wexford":"62337","Widzew Łódź":"8024","Wiedenbrück":"95106","Wigan Athletic":"8528","Wil":"10175","Willem II":"8525","Wilstermann":"1892","Wimborne Town":"282358","Winterthur":"7894","Wisła Płock":"8243","Woking":"8345","Wolfsberger AC":"1954","Wolfsburg":"8721","Wolverhampton Wanderers":"8602","Wolverhampton Wanderers U18":"773683","Wolverhampton Wanderers U21":"773683","Worksop Town":"9894","Worthing":"282351","Wrexham":"9841","Wuhan Three Towns":"1029687","Wuppertaler SV":"8142","Wycombe Wanderers":"8676","Wydad Casablanca":"102050","Yacoub El Mansour":"1786714","Yaracuyanos":"176495","Yelimay Semey":"200281","Yeovil Town":"10198","Yokohama":"49615","Yokohama F. Marinos":"6581","York City":"9916","Young Boys":"10192","Ypsonas":"1075325","Yunnan Yukun":"1477056","Yverdon Sport":"6447","Zagłębie Lubin":"8021","Zalaegerszegi TE":"1667","Zamora":"4031","Zarzis":"102112","Zbrojovka Brno":"1673","Zemplín Michalovce":"9899","Zenit":"8698","Zhejiang Professional":"51443","Zhenys":"1614087","Zhetysu":"2118","Zimbru":"8039","Zira":"577619","Zlín":"1860","Zorya":"7770","Zrinjski":"10107","Zulte-Waregem":"10000","Zürich":"10243","aab":"8470","aalesund":"8404","aarau":"9930","aarhus fremad":"8109","abb":"1297346","aberdeen":"8485","academia puerto cabello":"657277","academico viseu":"1786","accrington stanley":"8671","adana demirspor":"1926","adelaide united":"8008","admira":"10053","ado den haag":"10217","adt":"1104719","aek athens":"8563","aek larnaca":"7797","ael":"2134","af elbasani":"10038","afc telford united":"6315","afc totton":"275027","afc wimbledon":"158319","afturelding":"163251","agf":"8071","aguilas doradas":"193025","aik":"8349","airdrieonians":"8176","ajax":"8593","ajax ii":"163363","akhmat grozny":"8708","akritas":"184615","akron togliatti":"1068364","aktobe":"8000","al ahli":"2530","al akhdoud":"582759","al ettifaq":"101915","al fateh":"177356","al feiha":"582749","al hazem":"101911","al hilal":"2529","al ittihad":"8577","al khaleej":"550433","al kholood":"1523706","al najma":"1523707","al nassr":"101918","al qadisiyah":"101919","al riyadh":"582739","al shabab":"101916","al taawon":"205686","alajuelense":"6335","alanyaspor":"4678","albacete":"8393","albinoleffe":"9832","albirex niigata":"4425","alcione milano":"655295","alcorcon":"161750","aldershot town":"8465","alemannia aachen":"8396","alfreton town":"6258","algeciras":"7811","alianza":"193029","alianza atletico":"4410","alianza lima":"6398","alianza universidad":"314221","almere city":"4116","almeria":"9865","altrincham":"9915","aluminij":"1862","alverca":"9780","always ready":"805913","amazonas":"1340094","amazulu":"102100","amed sk":"96498","america":"6576","america de cali":"10280","america mineiro":"1757","amiens sc":"8587","amstetten":"8326","anderlecht":"8635","anderlecht ii":"1378461","angelholm":"8189","angers sco":"8121","ankara keciorengucu":"8387","annecy":"293352","anorthosis":"6243","ansan greeners":"821875","antalyaspor":"1931","antequera":"161849","antwerp":"9988","anyang":"429440","anzoategui fc":"1349498","apoel":"8621","apollon":"8003","ararat":"866109","araz":"485832","arbroath":"8280","arda":"944173","arenas club":"189631","arenteiro":"1314965","arezzo":"9849","arges":"9732","ariana":"1331261","aris":"2136","arka gdynia":"8322","arlanda":"841094","arminia bielefeld":"9912","arouca":"158085","arsenal":"9825","arsenal u18":"950214","arsenal u19":"950214","arsenal u21":"950214","artis brno":"106189","arzignano valchiampo":"583958","as soliman":"852755","asane":"10021","ascoli":"8522","ashdod":"6203","ask bravo":"856680","assyriska":"10225","astana":"166865","asteras tripolis":"80654","aston villa":"10252","aston villa u16":"1070261","aston villa u18":"1070261","aston villa u19":"1070261","aston villa u21":"1070261","astoria walldorf":"94938","atalanta":"8524","atalanta u23":"1524591","athletic bilbao":"8315","athletic club":"1221604","athletico paranaense":"10273","athlone town":"2378","atlanta united":"773958","atlanta united ii":"915806","atlas":"6577","atletico bucaramanga":"4401","atletico de san luis":"6358","atletico go":"165545","atletico grau":"920789","atletico madrid":"9906","atletico madrid b":"161759","atletico mineiro":"10272","atletico nacional":"6368","atletico sanluqueno":"189730","atletico tembetary":"1299349","atromitos":"10187","atyrau":"2349","aubagne":"293443","aucas":"6608","auckland fc":"1642068","audace cerignola":"867620","audax italiano":"4058","augsburg":"8406","aurora":"49720","austin fc":"1218886","austin fc ii":"1451870","austria klagenfurt":"10009","austria lustenau":"9982","austria salzburg":"206091","austria wien":"10011","austria wien ii":"10248","auxerre":"8583","avai":"104822","avellino":"6722","avispa fukuoka":"8270","avs":"1889","ayacucho":"165147","ayr united":"9913","az":"10229","az ii":"681217","b.93":"8453","backa topola":"676140","bahia":"7877","bahlinger sc":"2393","bala town":"175654","balingen":"145498","ballymena united":"4063","baltika":"49694","bandrmaspor":"162975","banfield":"10087","banga":"169157","bangor":"77755","banik ostrava":"6362","banik ostrava ii":"1154238","barakaldo":"7734","barcelona":"8634","bari":"9976","barnet":"8175","barnsley":"8283","barockstadt fulda-lehnerz":"465626","barrow":"6350","barry town united":"1603","basel":"9931","bastia":"7794","bath city":"6095","bayer leverkusen":"8178","bayern alzenau":"95039","bayern munchen":"9823","bb erzurumspor":"281467","bedford town":"8717","beerschot va":"583877","beijing guoan":"4177","beitar jerusalem":"8173","bellinzona":"6493","ben guerdane":"316413","benevento":"6266","benfica":"9772","benfica ii":"338302","beroe":"10126","besiktas":"10188","betis deportivo":"161780","bfc daugavpils":"197864","binacional":"916336","birmingham city":"8658","birmingham city u18":"1796111","birmingham city u21":"1796111","bkma":"1078402","blackburn rovers":"8655","blackburn rovers u18":"773685","blackburn rovers u21":"773685","blackpool":"8483","blau-wei linz":"2433","blaublitz akita":"194015","blooming":"49678","bnei sakhnin":"8718","bnei yehuda":"2215","boca juniors":"10077","bochum":"9911","bochum ii":"8200","bod / glimt":"8402","bodrumspor":"658811","bohemians":"4594","bohemians 1905":"1670","bolivar":"5983","bologna":"9857","bolton wanderers":"8559","boluspor":"4675","bonner sc":"95047","borac banja luka":"10116","boreham wood":"2488","borussia dortmund":"9789","borussia dortmund ii":"8395","borussia m'gladbach":"9788","borussia m'gladbach ii":"8278","boston river":"188313","boston united":"8646","botafogo":"8517","botafogo sp":"8355","botev plovdiv":"10131","botev vratsa":"187880","botosani":"188191","boulogne":"4170","bourg-en-bresse":"6246","bournemouth":"8678","boyaca chico":"6255","bra":"474518","brackley town":"158321","bradford city":"8484","brage":"6690","braintree town":"5763","brann":"8468","brattvag":"47403","bray wanderers":"1629","bregenz":"80619","breidablik":"8332","brentford":"9937","brescia":"189481","brest":"8521","brighton":"10204","brighton u18":"773678","brighton u21":"773678","brisbane roar":"8118","bristol city":"8427","bristol rovers":"10104","briton ferry":"560955","brndby":"8595","bromley":"45729","brommapojkarna":"8501","bryne":"8531","bucheon 1995":"429441","burgos":"7876","burnley":"8191","burnley u18":"1796112","burnley u21":"1796112","burton albion":"9792","busan i'park":"6092","buxton":"161824","bylis ballsh":"10026","ca bizertin":"102107","cacereno":"7809","cadiz":"8385","caen":"7819","caernarfon town":"2198","cagliari":"8529","cambridge united":"9834","cambuur":"7788","campobasso":"212658","carabobo":"49681","caracas":"7850","cardiff city":"8344","cardiff mu":"560953","carlisle united":"10196","carolina core":"1610955","carpi":"208931","carrarese":"6488","carrick rangers":"187969","cartagena":"8554","cartagines":"49732","casa pia ac":"212821","casarano":"6460","casertana":"277990","castellon":"10279","catania":"8530","catanzaro":"10168","cavese":"6063","ceara":"172341","celje":"4622","celta de vigo":"9910","celta fortuna":"161743","celtic":"9925","central coast mariners":"8164","cercle brugge":"9984","cerezo osaka":"4692","cerro":"1836","cerro largo":"148967","cerro porteno":"6295","cesena":"584022","ceske budejovice":"7840","ceuta":"357259","cf montreal":"161195","cfr cluj":"9731","changchun yatai":"6401","chapecoense":"197693","charleroi":"9986","charlotte fc":"1323940","charlton athletic":"8451","chateauroux":"9854","chattanooga":"521005","chaves":"9774","chelmsford city":"45724","chelsea":"8455","chelsea u18":"773652","chelsea u19":"773652","chelsea u21":"773652","cheltenham town":"8680","chengdu rongcheng":"737052","cheonan city":"187960","cherno more":"10141","chesham united":"207145","chester":"9797","chesterfield":"9786","chicago fire":"6397","chicago fire ii":"1348118","chippa united":"316438","chippenham town":"7962","chorley":"274599","chrudim":"279088","chungbuk cheongju":"833651","chungnam asan":"429442","cienciano":"1845","cincinnati":"722265","cincinnati ii":"1348109","cittadella":"6485","clermont":"8311","cliftonville":"1703","club africain":"102102","club brugge":"8342","club brugge ii":"1173026","club tijuana":"162418","cobh ramblers":"2383","cobresal":"4055","codm meknes":"102032","colchester united":"8416","coleraine":"2202","colo colo":"7815","colorado rapids":"8314","colorado rapids ii":"1348103","columbus crew":"6001","columbus crew ii":"1348126","colwyn bay":"207869","comerciantes unidos":"536945","como":"10171","concarneau":"47207","connah's quay":"2193","consadole sapporo":"112688","coquimbo unido":"4062","cordoba":"7869","corinthians":"9808","coritiba":"9767","cork city":"2201","corum fk":"357274","cosenza":"6456","coventry city":"8669","cracovia krakow":"2186","crawley town":"8647","crb":"104821","cremonese":"7801","crewe alexandra":"9784","criciuma":"7729","crotone":"9884","crown legacy fc":"1451868","crusaders":"1937","cruz azul":"6578","cruzeiro":"9781","crvena zvezda":"8687","crystal palace":"9826","crystal palace u18":"1267874","crystal palace u21":"1267874","cs sfaxien":"102106","csf balti":"8012","csikszereda miercurea ciuc":"583690","cska 1948 sofia":"10144","cska moskva":"9760","cska sofia":"10144","cuiaba":"197815","cukaricki":"6374","cultural leonesa":"1753","curzon ashton":"158390","cusco":"305171","dac":"103598","dacia-buiucani":"188151","daegu":"133897","daejeon citizen":"133900","dagenham & redbridge":"8009","dainava":"254228","dalian young boy":"1477043","dallas":"6399","danubio":"8562","darlington 1883":"8598","darmstadt 98":"8262","dartford":"161813","dc united":"6602","de graafschap":"8526","debrecen":"8369","defensa y justicia":"161730","defensor sporting":"7796","degerfors":"6544","delfin":"519457","den bosch":"9835","dender":"7947","deportes iquique":"162904","deportes limache":"584840","deportivo alaves":"9866","deportivo cali":"6387","deportivo cuenca":"4144","deportivo garcilaso":"920788","deportivo la coruna":"9783","deportivo la guaira":"176496","deportivo pasto":"4405","deportivo pereira":"4404","deportivo recoleta":"1427854","deportivo saprissa":"6607","deportivo tachira":"1896","derby county":"10170","derby county u18":"773680","derby county u21":"773680","derry city":"8338","dhamk":"582823","difaa el jadida":"102033","dijon":"9836","dila":"2217","dinamo batumi":"6193","dinamo bucuresti":"10271","dinamo city":"10027","dinamo moskva":"9763","dinamo tbilisi":"7755","dinamo zagreb":"10156","diosgyor":"2476","djurgarden":"9802","dobrudzha 1919":"10140","dolomiti bellunesi":"1295924","domzale":"8154","doncaster rovers":"9903","dordrecht":"6631","dorking wanderers":"580438","dover athletic":"4454","drogheda united":"8339","dukla praha":"88657","dundalk":"1853","dundee":"8284","dundee united":"9938","dunfermline athletic":"8457","dungannon swifts":"4615","dunkerque":"47214","durban city":"149599","dynamo dresden":"8480","dynamo kyiv":"8688","dynamo makhachkala":"1068353","dziugas telsiai":"624858","eastbourne borough":"6627","eastleigh":"161803","ebbsfleet united":"9794","egersund":"4722","egnatia rrogozhine":"10039","ehime":"162198","eibar":"8372","eindhoven":"6416","eintracht braunschweig":"9776","eintracht frankfurt":"9810","eintracht trier":"7774","el nacional":"6612","elche":"10268","eldense":"8288","elfsborg":"8014","elversberg":"8232","emelec":"1850","emmen":"6660","empoli":"8534","energie cottbus":"8398","enfield town":"282365","enkoping":"8425","enosis":"4126","envigado":"4402","epitsentr kamyanets-podilskyi":"1395678","erzgebirge aue":"8319","es tunis":"8153","esbjerg":"8285","esenler erokspor":"863838","eskilsminne":"303470","eskilstuna":"6238","espanyol":"8558","estoril":"7842","estrela amadora":"1074320","estudiantes":"10094","estudiantes de merida":"93061","ethnikos achnas":"8334","etoile carouge":"6366","etoile du sahel":"6366","eupen":"6351","europa":"189639","everton":"8668","everton u14":"773653","everton u18":"773653","everton u21":"773653","excelsior":"10218","exeter city":"9833","eyupspor":"4681","fagiano okayama":"164739","falkenberg":"6545","falkirk":"8596","famalicao":"1634","far rabat":"102035","farense":"6004","farnborough":"7954","farul constanta":"210132","fatih karagumruk":"2088","fc andorra":"494050","fc bocholt":"557692","fc kosice":"969268","fcs bucuresti":"9723","feirense":"4064","felgueiras 1932":"474326","fenerbahce":"8695","ferencvaros":"8222","ferroviaria":"581832","feyenoord":"10235","fh":"8151","finn harps":"1627","fiorentina":"8535","first vienna":"2030","fk auda":"2106","fk liepaja":"8016","fk metta":"197869","fk tukums 2000/telms":"197870","flamengo":"9770","flamurtari vlore":"10030","fleetwood town":"45723","fleury 91 fc":"238687","flint town united":"316297","flora":"8155","floridsdorfer ac":"8274","fluminense":"9863","foggia":"6466","forest green rovers":"9828","forli":"6071","fortaleza":"8287","fortuna dusseldorf":"8194","fortuna dusseldorf ii":"95052","fortuna koln":"7786","fortuna sittard":"6422","fram":"6291","francs borains":"96953","fredericia":"8454","fredrikstad":"8417","freiburg":"8358","freiburg ii":"6594","frosinone":"9891","fs jelgava":"192962","fsv frankfurt":"88885","fujieda myfc":"305776","fulham":"9879","fulham u18":"860801","fulham u21":"860801","fus rabat":"102036","fylde":"282396","gabes":"206148","gagra":"154186","gais":"8297","galatasaray":"8637","galway united":"520517","gamba osaka":"6582","gangwon":"164734","gareji":"1230631","gateshead":"6189","gaziantep":"4081","gefle":"7997","genclerbirligi":"7800","general caballero jlm":"1055181","genk":"9987","genk ii":"1378463","genoa":"10233","gent":"9991","gent ii":"1379188","getafe":"8305","giana erminio":"568741","gif sundsvall":"8359","gil vicente":"9764","gillingham":"10173","gimcheon sangmu":"133901","gimnastic tarragona":"8400","gimpo citizen":"833649","girona":"7732","giugliano":"6040","glenavon":"1956","glentoran":"2203","gnistan":"2361","go ahead eagles":"6433","goias":"9862","golden arrows":"102097","gorica":"206560","gornik zabrze":"8020","goztepe":"1925","granada":"7878","grasshopper":"9956","grazer ak":"10012","greenock morton":"8648","gremio":"9769","gremio novorizontino":"581838","grenoble":"9855","greuther furth":"8357","grimsby town":"10005","grobina":"662738","groningen":"8674","grorud":"4201","guabira":"114830","guadalajara":"7807","guadalupe":"855904","gualberto villarroel sj":"1504770","guarani":"1893","gubbio":"6061","guidonia montecelio":"1667898","guingamp":"9747","gutersloh":"6200","gwangju":"245905","gyeongnam":"133899","gyori eto":"5755","hacken":"8428","hajduk split":"10154","haka":"7870","halifax town":"10195","halmstad":"8310","hamburger sv":"9790","hamkam":"8448","hammarby":"8248","hammarby talang":"4438","hampton & richmond":"105552","hanacka":"2404","haninge":"628812","hannover 96":"9904","hansa rostock":"8294","hapoel acre":"426452","hapoel afula":"426452","hapoel be'er sheva":"9754","hapoel hadera":"857444","hapoel haifa":"8301","hapoel jerusalem":"459591","hapoel kfar saba":"6280","hapoel kfar shalem":"1177310","hapoel nof hagalil":"4125","hapoel petah tikva":"9755","hapoel raanana":"2096","hapoel ramat gan":"89753","hapoel rishon lezion":"1831","hapoel tel aviv":"10181","harju jk":"673053","harrogate town":"7946","hartberg":"10056","hartlepool united":"8488","hassania agadir":"102037","hassleholms if":"418688","hatayspor":"95749","haugesund":"8512","havelse":"89338","haverfordwest county":"2194","hb kge":"8289","hdd":"7937","hearts":"9860","hebburn town":"292923","hednesford town":"9923","heerenveen":"10228","hegelmann litauen":"736555","heidenheim":"94937","hellas verona":"9876","helmond sport":"6417","helsingborg":"9859","hemel hempstead town":"161831","henan":"51442","heracles":"9791","hercules":"10278","herediano":"49726","hereford fc":"799249","hermannstadt":"864269","hertha bsc":"8177","hessen kassel":"8253","hibernian":"10251","hillerd":"9940","hjk":"9861","hobro":"9950","hoffenheim":"8226","hoffenheim ii":"94940","holstein kiel":"8150","homburg":"1734","hornchurch":"4047","horsens":"9814","horsham":"105554","houston dynamo":"8259","houston dynamo ii":"1348104","hradec kralove":"1712","huachipato":"4056","huddersfield town":"9796","huesca":"96925","huntsville city":"1445755","huracan":"10081","husqvarna":"6119","hvidovre":"10240","hwaseong":"739800","hyde united":"161802","ia":"8004","iberia 1999":"480291","ibiza":"1123073","ibv":"8299","ifk goteborg":"9893","ifk norrkoping":"8449","ifk skovde":"610365","igdr fk":"1281818","ilves":"162146","imabari":"820969","imisli":"1786024","imt novi beograd":"568569","incheon united":"133895","independiente":"10078","independiente del valle":"192875","independiente petrolero":"958325","ingolstadt":"8234","inter miami":"960720","inter miami ii":"1348111","inter turku":"6550","internacional":"8702","internazionale":"8636","internazionale ii":"1790497","ipswich town":"9902","ipswich town u18":"1796115","ipswich town u21":"1796115","ironi kiryat shmona":"2095","ironi modi'in":"1691612","ironi tiberias":"543580","istanbul basaksehir":"1933","istanbulspor":"106560","istra 1961":"6038","ittihad tanger":"316657","iwaki":"860934","jablonec":"7758","jagiellonia biaystok":"1957","jahn regensburg":"7789","jaro":"8473","javor ivanjica":"2391","jef united":"9756","jeju sk":"133898","jeonbuk motors":"46038","jeonnam dragons":"109377","jeunesse sportive omrane":"1669235","jonkopings sodra":"8510","juan pablo ii college":"1573153","juarez":"649424","jubilo iwata":"8065","junior":"2254","juve stabia":"6106","juventud":"9883","juventud torremolinos":"371716","juventude":"10274","juventus":"9885","juventus next gen":"956184","ka":"2165","kairat":"8037","kairouan":"177179","kaisar":"2125","kaiserslautern":"8350","kaizer chiefs":"6279","kalmar":"9892","kapaz":"4150","kapfenberger sv":"9979","karlberg":"303472","karlsruher sc":"8295","karlstad":"627694","karpaty":"8691","karvan":"8045","karvina":"143833","kashima antlers":"4397","kashiwa reysol":"8699","kasmpasa":"4685","kataller toyama":"164737","katowice":"4023","kauno zalgiris":"439132","kawasaki frontale":"6304","kawkab marrakech":"102042","kayserispor":"10182","kazincbarcika":"2280","kbenhavn":"8391","kerry":"1426348","kfar kasem":"752833","kfum":"2305","khemis zemamra":"950070","kickers offenbach":"8407","kidderminster harriers":"10284","kifissia":"488099","kilmarnock":"8597","king's lynn town":"45731","kiryat yam":"1691614","kocaelispor":"1569","kolding if":"6308","kolkheti poti":"2218","koln":"8722","koln ii":"8459","kolos kovalivka":"599924","komarno":"611956","kongsvinger":"8179","konyaspor":"8622","koper":"5772","korona kielce":"8245","kortrijk":"8571","kr":"8130","krasnodar":"168719","kristiansund":"8605","krylya sovetov":"8709","kryvbas kr":"558259","ktp":"6701","kudrivka":"1763072","kups":"1693","kuressaare":"4146","kyoto sanga":"8542","kyzyl-zhar":"2120","la equidad":"47240","la louviere":"1218969","la serena":"1891","landskrona":"8511","lanus":"10082","larissa":"8120","larne":"2206","las palmas":"8306","lask":"9977","latina":"212660","lausanne sport":"7730","laval":"7853","lazio":"8543","ldu quito":"6721","le havre":"9746","le mans":"8682","le puy f.43 auvergne":"293257","leamington":"5764","lecce":"9888","lecco":"6512","lech poznan":"2182","lechia gdansk":"8030","leeds united":"8463","leeds united u17":"1177187","leeds united u18":"1177187","leeds united u21":"1177187","leganes":"7854","legia warszawa":"8673","leicester city":"8197","leicester city u18":"773642","leicester city u21":"773642","leixoes":"6421","lens":"8588","leon":"1841","levadia":"1588","levadiakos":"4493","levante":"8581","levski sofia":"8632","leyton orient":"8351","libertad":"1345405","liefering":"1915","liege":"6363","lierse kempenzonen":"465631","lille":"8639","lillestrm":"8476","lincoln city":"8430","linfield":"7971","liverpool":"8650","liverpool u17":"1070259","liverpool u18":"1070259","liverpool u19":"1070259","liverpool u21":"1070259","livingston":"8282","livorno":"8537","ljungskile":"8500","llanelli town":"8341","llaneros":"348397","lnz cherkasy":"2143","lokeren-temse":"213307","lokomotiv moskva":"8710","lokomotiv plovdiv":"10129","lokomotiv sofia 1929":"10128","lokomotiva zagreb":"175388","lommel sk":"6702","longford town":"4569","lorient":"8689","los angeles fc":"867280","los angeles galaxy":"6637","los angeles ii":"1451871","los chankas":"741328","ludogorets":"210173","lugano":"7896","lugo":"8206","lumezzane":"6452","lund":"6174","lusitania fc lourosa":"188154","luton town":"8346","luzern":"10199","lyn":"10224","lyngby":"9907","macara":"6609","macarthur":"1209973","maccabi bnei raina":"1121750","maccabi haifa":"10185","maccabi herzliya":"2097","maccabi kabilio jaffa":"196257","maccabi netanya":"1832","maccabi petah tikva":"9755","maccabi tel aviv":"7855","macclesfield town":"8599","machida zelvia":"194011","magdeburg":"8188","magesi":"429859","maghreb fes":"102043","maidenhead united":"45725","maidstone united":"8131","mainz 05":"9905","mainz 05 ii":"8397","malaga":"9864","mallorca":"8661","malmo ff":"10237","mamelodi sundowns":"4530","manchester city":"8456","manchester city u18":"860800","manchester city u19":"860800","manchester city u21":"860800","manchester united":"10260","manchester united u18":"1070257","manchester united u21":"1070257","manisa f.k.":"658812","mansfield town":"9818","manta":"162922","mantova":"9889","marbella":"161781","maribor":"8340","mariehamn":"6634","marine":"161816","maritimo":"10212","marsa":"102105","marumo gallants":"352390","mazatlan":"1170234","mechelen":"8203","medellin":"2528","meizhou hakka":"585808","melbourne city":"203576","melbourne victory":"6230","melgar":"4417","merida ad":"8317","merthyr town":"5762","metalist 1925 kharkiv":"949030","metaloglobus":"404509","metlaoui":"405958","metropolitanos":"365280","metz":"8550","middelfart":"9969","middlesbrough":"8549","middlesbrough u18":"773660","middlesbrough u21":"773660","midtjylland":"8113","milan":"8564","millonarios":"4403","millwall":"10004","milsami":"175682","milton keynes dons":"8645","minnesota united":"207242","minnesota united ii":"1348105","miramar misiones":"4424","mirandes":"4032","mirassol":"163782","mito hollyhock":"162195","mjallby":"8127","mjndalen":"6541","mlada boleslav":"10180","mladost lucani":"1739","modena":"9887","molde":"9917","monaco":"9829","monagas":"49683","monastir":"102109","monopoli":"189506","montana":"46475","montedio yamagata":"164720","monterrey":"7849","montpellier":"10249","monza":"6504","morecambe":"8489","moreirense":"8348","moss":"8405","motherwell":"9927","motor lublin":"89466","msv duisburg":"8293","mtk":"7778","municipal liberia":"210220","mura":"2172","mushuc runa":"304929","mvv":"9838","nac breda":"9761","nacional":"10214","nacional asuncion":"49689","nacional potosi":"164353","nagoya grampus":"8006","nancy":"8481","nantes":"9830","napoli":"9875","napredak krusevac":"6050","nashville sc":"915807","nec":"8464","necaxa":"1842","neftchi":"4617","neom":"1699505","neuchatel xamax":"7955","new england":"6580","new england ii":"1121686","new york city":"546238","new york city ii":"1348108","new york rb":"6514","new york rb ii":"614318","newcastle jets":"6454","newcastle united":"10261","newcastle united u18":"860798","newcastle united u19":"860798","newcastle united u21":"860798","newport county":"10262","nice":"9831","nieciecza":"177361","nizhny novgorod":"657508","noah":"866111","nomme kalju":"112484","nordsjlland":"10202","norrby":"2014","north texas":"1004921","northampton town":"8651","norwich city":"9850","norwich city u18":"773658","norwich city u21":"773658","nottingham forest":"10203","nottingham forest u14":"1389162","nottingham forest u18":"1389162","nottingham forest u21":"1389162","notts county":"9819","novara":"6269","novi pazar":"187854","nublense":"49559","nurnberg":"8165","nyiregyhaza spartacus":"2035","o'higgins":"6296","ob":"8414","obolon":"583129","oddevold":"6160","odds":"7988","ofi":"7753","ofk beograd":"8692","oh leuven":"1773","oita trinita":"4427","okzhetpes":"2128","oldham athletic":"9785","oleksandria":"6072","olimpia":"6619","olimpija":"7872","olympiacos piraeus":"8638","olympic":"241064","olympic charleroi":"4137","olympic safi":"102047","olympique beja":"102104","olympique dcheira":"570487","olympique lyonnais":"9748","olympique marseille":"8592","omonia aradippou":"8044","omonia nicosia":"8044","once caldas":"6024","opava":"1713","operario pr":"197429","orbit college":"915983","ordabasy":"2127","orebro":"8527","orebro syrianska":"8527","orenburg":"132286","orense":"1014174","orgryte":"10002","oriente petrolero":"1844","orlando city":"267810","orlando city b":"722266","orlando pirates":"7866","orleans":"47211","osasuna":"8371","osasuna promesas":"161778","osijek":"10157","oskarshamns aik":"2015","osnabruck":"9775","ospitaletto":"6494","oster":"8641","ostersunds fk":"2004","otelul":"9736","oulu":"4449","ourense cf":"7859","oxford city":"161836","oxford united":"8653","pachuca":"7848","pacos de ferreira":"6403","paderborn":"8460","paderborn ii":"657648","padova":"583944","pafos":"2137","paide":"163540","paksi fc":"7986","palermo":"8540","palestino":"6455","palmeiras":"10283","panathinaikos":"10200","panetolikos fc":"162386","panevezys":"479143","panserraikos":"104814","paok":"8619","pardubice":"2406","paris":"6379","paris 13 atletico":"238671","parma":"10167","parnu jk vaprus":"828265","partick thistle":"8426","partizan":"7998","partizani tirana":"10028","patro eisden":"274583","pau":"6355","paysandu":"6546","pec zwolle":"6413","penafiel":"6547","penarol":"8450","pendikspor":"95745","penybont":"474592","perez zeledon":"49730","pergolettese":"474521","perth glory":"7961","perugia":"8685","pescara":"9878","peterborough sports":"674289","peterborough united":"8677","petrocub":"561981","petrolul 52":"188187","philadelphia union":"191716","philadelphia union ii":"722264","pianese":"584069","piast gliwice":"8028","picerno":"674807","pineto":"770928","pisa":"6479","plaza colonia":"4669","plymouth argyle":"8401","podbrezova":"2437","pogon szczecin":"8023","pohang steelers":"109373","polissya":"1181312","politehnica utm":"1771526","polokwane city":"149600","ponferradina":"8005","pontedera":"145016","pontevedra":"7862","port vale":"9799","portadown":"7984","portimonense":"9765","portland timbers":"307690","portland timbers ii":"614322","porto":"9773","porto ii":"338304","portsmouth":"8462","portuguesa":"49682","posusje":"10111","potenza":"6099","prescot cables":"161828","preston north end":"8411","preuen munster":"8171","pribram":"1672","primorje":"2171","pro patria":"6498","pro vercelli":"189486","progreso":"1838","prostejov":"358094","psg":"9847","psv":"8640","psv ii":"455494","puebla":"7847","pumas unam":"1946","puntarenas":"9935","puskas fc":"355346","pyunik":"6345","qabala":"8076","qarabag":"7981","qingdao hainiu":"4183","qingdao west coast":"1283248","queen's park":"8235","queens park rangers":"10172","queretaro":"1943","quevilly rouen":"2517","racing":"6043","racing club":"10080","racing ferrol":"8474","racing santander":"8696","radcliffe fc":"282390","radnicki kragujevac":"1675","radnicki nis":"6410","radnik bijeljina":"10124","radnik surdulica":"463461","radomiak radom":"5769","radomlje":"272871","raith rovers":"10250","raja casablanca":"102049","rakow czestochowa":"4024","randers":"8410","rangers":"8548","ranheim":"6563","rapid bucuresti":"9738","rapid wien":"10015","rapid wien ii":"1952","rapperswil-jona":"185504","raufoss":"9812","ravenna":"8545","rayo vallecano":"8370","rayo zuliano":"1267963","rb leipzig":"178475","rb omiya ardija":"4398","reading":"9798","reading u18":"773686","reading u21":"773686","real aviles":"189594","real betis":"8603","real madrid":"8633","real madrid castilla":"189680","real monarchs":"614324","real murcia":"8392","real oruro":"1504766","real oviedo":"8670","real salt lake":"6606","real sociedad":"8560","real sociedad b":"161744","real tomayapo":"1074622","real valladolid":"10281","real zaragoza":"8394","red bull bragantino":"109705","red star":"6390","reggiana":"6500","reims":"9837","remo":"1626","renate":"177522","rennes":"9851","renofa yamaguchi":"614556","rfc seraing":"149408","rfs":"248871","rheindorf altach":"10008","richards bay":"866690","ried":"10017","riga fc":"624924","rijeka":"10162","rimini":"9886","rio ave":"7841","riteriai":"257518","river plate":"10076","rizespor":"2166","rkc waalwijk":"10219","roasso kumamoto":"162196","rochdale":"8493","roda jc":"9803","rodez":"4120","rodinghausen":"465376","roma":"8686","rosario central":"10084","rosenborg":"8422","rosengard":"6170","ross county":"8649","rostov":"8705","rot-wei oberhausen":"7782","rot-weiss essen":"8296","rotherham united":"8119","rouen":"8582","rsb berkane":"316652","rubin kazan'":"8683","rudar prijedor":"175797","rukh lviv":"859316","ruzomberok":"10186","rwd molenbeek":"9992","saarbrucken":"8271","sabadell":"4033","sabah":"951893","sagan tosu":"162193","saint-etienne":"9853","sakaryaspor":"4124","salernitana":"6480","salford city":"282326","salisbury":"1114695","salzburg":"10013","sambenedettese":"8482","samgurali":"316432","sampdoria":"9882","samsunspor":"9750","san antonio bulo bulo":"1297060","san carlos":"49728","san diego":"1701119","san lorenzo":"10083","sandefjord":"8609","sandhausen":"8086","sandviken":"6241","sanfrecce hiroshima":"6224","santa clara":"1567","santa fe":"7818","santos":"8514","santos laguna":"7857","sao paulo":"10277","sarajevo":"10105","sarpsborg 08":"8509","saryer":"2090","sassuolo":"7943","scarborough athletic":"580382","schalke 04":"10189","schalke 04 ii":"8198","schott mainz":"555501","schweinfurt":"7780","scunthorpe united":"8412","seattle sounders":"130394","sekhukhune united":"612014","seongnam":"6614","seoul":"92630","seoul e-land":"616212","septemvri sofia":"312976","serik belediyespor":"914196","servette":"9777","sevilla":"8302","sevilla atletico":"91431","sgv freiberg":"94935","shakhtar donetsk":"9728","shamakhi fk":"2103","shamrock rovers":"4131","shandong taishan":"8623","shanghai port":"198616","shanghai shenhua":"6628","sheffield united":"8657","sheffield wednesday":"10163","shelbourne":"5751","shenzhen peng city":"930027","sheriff":"9729","shimizu s-pulse":"4426","shonan bellmare":"6180","shrewsbury town":"9896","siauliai":"1099941","sigma olomouc":"6461","silkeborg":"8415","sint-truiden":"9997","sion":"10179","siracusa":"674812","sirius":"6694","siroki brijeg":"10112","sivasspor":"6265","siwelele football club":"102099","sj earthquakes":"6603","sjk":"162162","sk beveren":"8475","sk poltava":"1395689","sk super nova salaspils":"981193","skalica":"555292","skeid":"8421","skovde aik":"6153","slaven belupo":"1581","slavia praha":"7787","slavia praha ii":"7787","slavia sofia":"10134","sligo rovers":"6361","sloga doboj":"187928","slough town":"6432","slovacko":"2021","slovan bratislava":"6019","slovan liberec":"10245","snderjyske":"8487","sochaux":"9874","sochi":"195601","sogndal":"8616","solihull moors":"161801","sollentuna":"111120","sonnenhof groaspach":"94941","sorrento":"88998","south shields":"865163","southampton":"8466","southampton u18":"773645","southampton u21":"773645","southend united":"8652","southport":"10197","sparta praha":"10247","sparta praha ii":"132215","sparta rotterdam":"8614","spartak moskva":"8643","spartak subotica":"176525","spartak trnava":"4662","spartak varna":"10145","spartanii selemet":"771910","spennymoor town":"557101","spezia":"9881","sport boys":"4412","sport huancayo":"165148","sport recife":"6305","sportfreunde lotte":"95103","sportfreunde siegen":"9757","sporting braga":"10264","sporting cp":"9768","sporting cp ii":"338301","sporting cristal":"1848","sporting fc":"776638","sporting gijon":"9869","sporting kc":"6604","sporting kc ii":"722268","sportivo ameliano":"1242560","sportivo luqueno":"49687","sportivo trinidense":"59844","st. gallen":"10190","st. johnstone":"8467","st. louis city":"1427963","st. louis city ii":"1346404","st. mirren":"9800","st. patrick's ath.":"1854","st. pauli":"8152","st. polten":"1907","stabk":"9918","stade briochin":"685213","stade lausanne-ouchy":"289334","stade nyonnais":"2442","stade tunisien":"102116","standard liege":"9985","start":"9919","steinbach":"557592","stellenbosch fc":"207873","stevenage":"10253","stjarnan":"6343","stockholm inter":"1011931","stockport county":"10007","stocksund":"916701","stoke city":"10194","stoke city fc u15":"773650","stoke city u18":"773650","stoke city u21":"773650","strasbourg":"9848","stripfing":"611179","strmsgodset":"8180","sturm graz":"10014","sturm graz ii":"1921","stuttgart":"10269","stuttgart ii":"8458","stuttgarter kickers":"8195","sudtirol":"189475","suduva":"8337","sumqayt":"213987","sunderland":"8472","sunderland u17":"773657","sunderland u18":"773657","sunderland u21":"773657","sutton united":"158316","suwon":"187951","suwon bluewings":"88517","swansea city":"10003","swindon town":"9795","sydney":"10164","taborsko":"157007","tacoma defiance":"614327","talavera cf":"357239","tallinna kalev":"49578","tamworth":"10254","tarazona":"209196","tartu tammeka":"4147","tatran presov":"8010","team altamura":"867623","team thoren":"191427","tecnico universitario":"113054","telavi":"1168646","telstar":"6414","tenerife":"9867","teplice":"4721","ternana":"6457","teruel":"190091","teuta durres":"10037","the new saints":"7852","the strongest":"2527","the town":"1348115","thun":"10191","tianjin tigers":"4189","tigres uanl":"8561","tirana":"10029","tobol":"7983","tokushima vortis":"162199","tokyo":"4399","tokyo verdy":"6223","tolima":"1894","toluca":"6618","tonbridge angels":"161808","tondela":"188163","top oss":"7781","torino":"9804","toronto":"56453","toronto ii":"614319","torpedo kutaisi":"2216","torquay united":"10193","torque":"395613","torreense":"212820","torres":"7856","torslanda":"6162","tottenham hotspur":"8586","tottenham hotspur u18":"860802","tottenham hotspur u19":"860802","tottenham hotspur u21":"860802","toulouse":"9941","trabzonspor":"9752","tranmere rovers":"8313","trans":"2252","trapani":"208936","treaty united":"1233534","trelleborg":"8333","trencin":"6496","trento":"6097","triestina":"9872","trollhattan":"6183","troms":"8608","troyes":"10242","truro city":"177067","ts galaxy fc":"953498","turan turkistan":"1234149","turan-t":"4674","twente":"8611","ucd":"1578","ucv":"188213","ud oliveirense":"1785","udinese":"8600","ujpest":"8043","ulm":"8201","ulsan hyundai":"133896","ulytau":"1622701","umea":"8601","umranyespor":"281460","uniao de leiria":"9771","union berlin":"8149","union espanola":"7843","union la calera":"192435","union magdalena":"4408","union saint-gilloise":"7978","unionistas de salamanca":"780591","unirea slobozia":"364411","united nordic":"1144284","universidad catolica":"6458","universidad de chile":"6310","universitario":"4409","universitario de vinto":"879029","universitatea cluj":"89022","universitatea craiova":"480286","urartu":"7979","urawa reds":"6244","usti nad labem":"5733","uta arad":"584663","utc cajamarca":"425692","utrecht":"9908","utrecht ii":"278960","uts rabat":"320835","utsikten":"73158","v-varen nagasaki":"194016","vaduz":"9824","valencia":"10267","valenciennes":"9873","valerenga":"8007","valur":"8064","vancouver whitecaps":"307691","vancouver whitecaps ii":"614326","vanspor fk":"146408","varazdin":"10165","varbergs":"6692","varda se":"465382","varnamo":"6181","vasalund":"1967","vasco da gama":"10276","vasteras sk":"6194","vegalta sendai":"162192","vejle":"8231","velbert":"2564","velez":"10122","velez sarsfield":"10079","venezia":"7881","ventforet kofu":"8539","ventura county":"521005","veres":"1175395","verl":"7783","versailles":"191111","vestri":"750462","viborg":"9939","vicenza":"145007","viking":"8478","vikingur reykjavik":"6017","viktoria koln":"276267","viktoria plzen":"6033","viktoria zizkov":"6096","vila nova":"109706","villarreal":"10205","villarreal b":"161771","villefranche":"161694","vinotinto de ecuador":"1446544","virtus entella":"208932","virtus verona":"474519","vis pesaro":"6049","vissel kobe":"4688","vitesse":"8277","vitoria":"7733","vitoria guimaraes":"7844","vizela":"4531","vlasim":"175807","vllaznia shkoder":"10034","vojvodina":"6406","volendam":"6601","volos nfc":"885256","volta redonda":"198135","vora":"585403","vps":"6597","vukovar":"45228","vvv venlo":"9839","vysocina jihlava":"1949","waldhof mannheim":"9743","walsall":"10006","wanderers":"7863","waterford fc":"6042","watford":"9817","wealdstone":"161812","wehen wiesbaden":"8196","wellington phoenix":"78785","werder bremen":"8697","west bromwich albion":"8659","west bromwich albion u18":"773656","west bromwich albion u21":"773656","west ham united":"8654","west ham united u14":"773649","west ham united u18":"773649","west ham united u21":"773649","westerlo":"10001","western sydney wanderers":"323834","weston-super-mare":"6314","wexford":"62337","widzew odz":"8024","wiedenbruck":"95106","wigan athletic":"8528","wil":"10175","willem ii":"8525","wilstermann":"1892","wimborne town":"282358","winterthur":"7894","wisa pock":"8243","woking":"8345","wolfsberger ac":"1954","wolfsburg":"8721","wolverhampton wanderers":"8602","wolverhampton wanderers u18":"773683","wolverhampton wanderers u21":"773683","worksop town":"9894","worthing":"282351","wrexham":"9841","wsg swarovski tirol":"1583","wspg wels":"946908","wuhan three towns":"1029687","wuppertaler sv":"8142","wycombe wanderers":"8676","wydad casablanca":"102050","yacoub el mansour":"1786714","yaracuyanos":"176495","yelimay semey":"200281","yeovil town":"10198","yokohama":"49615","yokohama f. marinos":"6581","york city":"9916","young boys":"10192","ypsonas":"1075325","yunnan yukun":"1477056","yverdon sport":"6447","zagebie lubin":"8021","zalaegerszegi te":"1667","zalgiris":"4616","zamora":"4031","zarzis":"102112","zbrojovka brno":"1673","zeleznicar pancevo":"676141","zeljeznicar":"10108","zemplin michalovce":"9899","zenit":"8698","zhejiang professional":"51443","zhenys":"1614087","zhetysu":"2118","zilina":"6022","zimbru":"8039","zira":"577619","zlin":"1860","zorya":"7770","zrinjski":"10107","zulte-waregem":"10000","zurich":"10243","Águilas Doradas":"193025","Ängelholm":"8189","Åsane":"10021","Çorum FK":"357274","Étoile Carouge":"6366","ÍA":"8004","ÍBV":"8299","Ñublense":"49559","Örebro":"8527","Örebro Syrianska":"8527","Örgryte":"10002","Öster":"8641","Östersunds FK":"2004","Újpest":"8043","Ústí nad Labem":"5733","Ümranıyespor":"281460","České Budějovice":"7840","Čukarički":"6374","İmişli":"1786024","İstanbul Başakşehir":"1933","İstanbulspor":"106560","Šiauliai":"1099941","Široki Brijeg":"10112","Žalgiris":"4616","Železničar Pancevo":"676141","Željezničar":"10108","Žilina":"6022"};
const BG          = '#0a0f1c';
const HEADER_L    = 'rgb(23,26,77)';
const HEADER_R    = 'rgb(17,22,42)';

// Default header accent by position (posKey: GK/CB/FB/CM/ATT/CF).
const POSITION_HEADER_COLORS = {
  GK: '#ef4444', CB: '#f97316', FB: '#fbc701', CM: '#14532d', ATT: '#22c55e', CF: '#3b82f6',
};
// Quick manual override — a plain color name instead of the position default.
// Row 1 is the original set; row 2 was added 2026-10-01 (picked to stay distinct
// after the header darkens them to ~28% brightness). The picker draws from this map.
const OVERRIDE_HEADER_COLORS = {
  Red: '#ef4444', Green: '#22c55e', Yellow: '#fbc701', White: '#e5e7eb', Black: '#0a0a0a', Blue: '#3b82f6',
  Purple: '#1800ad', Orange: '#ff914d', Pink: '#ff66c4',
  Navy: '#1e40af', Sky: '#38bdf8', Maroon: '#7f1d1d', Teal: '#14b8a6', Olive: '#808000', Grey: '#94a3b8',
  Brown: '#92400e', Violet: '#8b5cf6', Magenta: '#d946ef',
};
const HEADER_COLOR_ROWS = [
  ['Red','Green','Yellow','White','Black','Blue','Purple','Orange','Pink'],
  ['Navy','Sky','Maroon','Teal','Olive','Grey','Brown','Violet','Magenta'],
];
// Silhouette used everywhere else in the app when a player has no real photo.
const PHOTO_FALLBACK = '/fallback.png';
// Biography text for the card HTML: escaped, newlines kept by white-space:pre-line.
const bioHtml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// Pitch position diagram — ported from PlayerScoutingCard.js's pitchDiagramSvg.
// 13 fixed slots; player's listed positions (in order) get Primary (dark green),
// Secondary (light green), Third (yellow-green) — everything else stays default grey.
const PITCH_SLOTS = {
  LB:  [98.6, 31.5],  LWB: [165, 31.5],   LW:  [260.7, 31.5],
  LCB: [83.6, 76.4],  GK:  [33, 110],     DM:  [113.5, 110],
  CM:  [165, 110.0],  AM:  [230.3, 110.0], ST: [287.9, 110.6],
  RCB: [83.4, 138.5], RB:  [98.6, 190.1], RWB: [165, 190.1], RW: [260.7, 189.9],
};
const PITCH_TOKEN_TO_SLOT = {
  GK:'GK', RB:'RB', RWB:'RWB', LCB:'LCB', CB:'LCB', RCB:'RCB', LB:'LB', LWB:'LWB',
  DMF:'DM', LDMF:'DM', RDMF:'DM', LCMF:'CM', RCMF:'CM', AMF:'AM',
  RAMF:'RW', RWF:'RW', RW:'RW', LAMF:'LW', LWF:'LW', LW:'LW', CF:'ST',
};
const POSITION_COLOR_TIERS = {
  Primary: '#00bf63', Secondary: '#7ed957', Third: '#c1ff72',
  Fourth: '#ffde59', Fifth: '#ffbd59', Sixth: '#ff914d', Seventh: '#ff3131',
};
const PITCH_DOT_DEFAULT = '#a3a3a3';

export function pitchDiagramSvg(player, manualColors) {
  // A manual tier map (same shape and tier names as the scouting card's picker)
  // wins outright; with none set, fall back to the automatic token walk below so
  // existing cards render exactly as they did.
  if (manualColors && Object.keys(manualColors).length) {
    const dc = {};
    for (const slot of Object.keys(PITCH_SLOTS)) {
      const tier = manualColors[slot];
      dc[slot] = tier ? (POSITION_COLOR_TIERS[tier] || tier) : PITCH_DOT_DEFAULT;
    }
    return pitchSvgFromColors(dc);
  }
  const posTokens = (player.position || '').split(',').map(t => t.trim()).filter(Boolean);
  const tierOrder = ['Primary', 'Secondary', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh'];
  const dotColors = {};
  Object.keys(PITCH_SLOTS).forEach(slot => { dotColors[slot] = PITCH_DOT_DEFAULT; });
  const usedSlots = new Set();
  let tierIdx = 0;
  for (const tok of posTokens) {
    const slot = PITCH_TOKEN_TO_SLOT[tok];
    if (!slot || usedSlots.has(slot) || tierIdx >= tierOrder.length) continue;
    usedSlots.add(slot);
    dotColors[slot] = POSITION_COLOR_TIERS[tierOrder[tierIdx]];
    tierIdx++;
  }
  return pitchSvgFromColors(dotColors);
}

function pitchSvgFromColors(dotColors) {
  const dots = Object.entries(PITCH_SLOTS).map(([slot, [x, y]]) =>
    `<circle cx="${x}" cy="${y}" r="14" fill="${dotColors[slot]}" filter="url(#dotShadow)"/>`
  ).join('');
  return `<svg viewBox="0 0 330 220" xmlns="http://www.w3.org/2000/svg" style="width:100%;height:100%;">
    <defs>
      <filter id="dotShadow" x="-50%" y="-50%" width="200%" height="200%">
        <feDropShadow dx="0" dy="1" stdDeviation="1" flood-color="#000000" flood-opacity="0.4"/>
      </filter>
    </defs>
    <rect x="0" y="0" width="330" height="220" fill="#0d1117" rx="6"/>
    <rect x="10" y="10" width="310" height="200" fill="none" stroke="#5a6478" stroke-width="2" rx="3"/>
    <line x1="165" y1="10" x2="165" y2="210" stroke="#5a6478" stroke-width="2"/>
    <circle cx="165" cy="110" r="28" fill="none" stroke="#5a6478" stroke-width="2"/>
    <circle cx="165" cy="110" r="1.5" fill="#5a6478"/>
    <rect x="10" y="65" width="35" height="90" fill="none" stroke="#5a6478" stroke-width="2"/>
    <rect x="10" y="85" width="14" height="50" fill="none" stroke="#5a6478" stroke-width="2"/>
    <path d="M 45 92 A 18 18 0 0 1 45 128" fill="none" stroke="#5a6478" stroke-width="2"/>
    <rect x="285" y="65" width="35" height="90" fill="none" stroke="#5a6478" stroke-width="2"/>
    <rect x="306" y="85" width="14" height="50" fill="none" stroke="#5a6478" stroke-width="2"/>
    <path d="M 285 92 A 18 18 0 0 0 285 128" fill="none" stroke="#5a6478" stroke-width="2"/>
    <circle cx="320" cy="110" r="1.5" fill="#5a6478"/>
    ${dots}
  </svg>`;
}
// ─── Heatmap extraction ────────────────────────────────────────────────────
// Heatmaps arrive as opaque PNGs with a pitch baked in — a flat pale green plus
// white lines. Compositing that onto the header can't work: mix-blend-mode is
// exactly the sort of CSS property this render pipeline drops silently, so it
// would look right on screen and break in the export.
//
// (Moved here from PlayerPager.js; PlayerPager re-exports it so existing
// importers are untouched.)
// So the background is removed at upload time instead, on a canvas, before the
// image ever reaches the card. The test is warmth: heat runs yellow -> red, all
// of which have red far above blue, while pale green (206,230,196) and white
// lines (255,255,255) have red and blue nearly equal. Alpha therefore comes from
// (R-B), squared so the faint wash at the edges falls away faster than the hot
// core, leaving the blobs on transparency with the pitch and its lines gone.
//
// The card then draws its OWN pitch underneath in the header's palette, which is
// what makes the heat sit in the design rather than on top of it.
export function extractHeat(dataUrl) {
  return new Promise((resolve) => {
    try {
      const img = new Image();
      img.onload = () => {
        try {
          const maxW = 1000;
          const scale = Math.min(1, maxW / img.width);
          const c = document.createElement('canvas');
          c.width = Math.max(1, Math.round(img.width * scale));
          c.height = Math.max(1, Math.round(img.height * scale));
          const g = c.getContext('2d');
          g.drawImage(img, 0, 0, c.width, c.height);
          const data = g.getImageData(0, 0, c.width, c.height);
          const px = data.data;
          for (let i = 0; i < px.length; i += 4) {
            const warmth = (px[i] - px[i + 2]) / 130;      // red over blue
            const a = Math.max(0, Math.min(1, warmth));
            px[i + 3] = Math.round(255 * a * a);
          }
          g.putImageData(data, 0, 0);
          resolve(c.toDataURL('image/png'));
        } catch (e) { resolve(dataUrl); }   // tainted canvas etc — use it raw
      };
      img.onerror = () => resolve(dataUrl);
      img.src = dataUrl;
    } catch (e) { resolve(dataUrl); }
  });
}

// ─── Position pitch (heat-style, shared with PlayerPager) ──────────────────
// Moved here from PlayerPager.js so both cards render it from ONE function —
// QuickCard is the canonical home for player-side shared renderers, and the
// quick card now offers this pitch as an alternative to pitchDiagramSvg above.
// A different system to pitchDiagramSvg, which is built for a 390px
// slot on a dark panel. Shrunk to 150px on a coloured band it read as noise:
// thirteen dots, ten of them grey and meaningless, on an opaque #0d1117 box that
// looked pasted onto the gradient.
//
// This draws only the positions the player actually plays, labelled, on a
// transparent outline in the band's own rule colour — so it sits IN the header
// rather than on top of it, and every mark on it carries information. Tier
// colours and the token-to-slot mapping are QuickCard's, so a player reads the
// same on both cards.
// One landscape slot set, attacking right. The upright version is gone: a pitch
// is landscape, every heatmap is landscape, and switching orientation between the
// two modes meant one card drew the same information two different shapes.
// Coordinates are on a 320x208 viewBox — 1.54:1, the real ratio — so nothing
// stretches whatever sits behind it.
// Header nudges. A wide or oddly-shaped badge can crowd the club name, and the two
// blocks need to move independently. Emitted only when non-zero: at 0 the style
// string is exactly what it was before these existed.
const _hdrNudge = (px) => {
  const n = Number(px);
  return Number.isFinite(n) && n !== 0 ? `transform:translateX(${n}px);` : '';
};

export const PP_SLOTS = {
  GK:  [26, 104],
  CB:  [70, 104],
  LB:  [62, 22], RB: [62, 186],
  LWB: [116, 22], RWB: [116, 186],
  DM:  [112, 104], CM: [158, 104], AM: [208, 104],
  LW:  [238, 28], RW: [238, 180],
  ST:  [280, 104],
};
// LCB, CB and RCB collapse to ONE slot. Wyscout emits the side a centre back
// happened to line up on, not a different position — a player listed "CB, RCB"
// was drawing two discs and printing "Centre Back" twice, once as his primary and
// once as his secondary. Which side he's comfortable on is a shading question,
// which the manual position-colour override already answers.
export const PP_TOKEN_TO_SLOT = {
  GK: 'GK', RB: 'RB', RWB: 'RWB', LCB: 'CB', CB: 'CB', RCB: 'CB', LB: 'LB', LWB: 'LWB',
  DMF: 'DM', LDMF: 'DM', RDMF: 'DM', LCMF: 'CM', RCMF: 'CM', CMF: 'CM', AMF: 'AM',
  RAMF: 'RW', RWF: 'RW', RW: 'RW', LAMF: 'LW', LWF: 'LW', LW: 'LW', CF: 'ST',
};
export const PP_TIERS = { Primary: '#00bf63', Secondary: '#7ed957', Third: '#c1ff72',
                   Fourth: '#ffde59', Fifth: '#ffbd59', Sixth: '#ff914d', Seventh: '#ff3131' };
export const PP_TIER_ORDER = ['Primary', 'Secondary', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh'];

// Full position names for the stated line. POSITION_LABELS carries these already
// but in "Right Winger (RW)" form; the code is printed separately here so the two
// can be typed differently.
export const POS_FULL = {
  GK: 'Goalkeeper', CB: 'Centre Back', LB: 'Left Back', RB: 'Right Back',
  LWB: 'Left Wing Back', RWB: 'Right Wing Back', DM: 'Defensive Midfielder',
  CM: 'Central Midfielder', AM: 'Attacking Midfielder',
  LW: 'Left Winger', RW: 'Right Winger', CF: 'Striker', ST: 'Striker',
};

// Which slots this player occupies, in tier order. Shared by the pitch and the
// editor, so the percentage boxes can only ever appear for slots actually drawn.
export function occupiedSlots(player, manualColors) {
  const out = [];
  if (manualColors && Object.keys(manualColors).length) {
    for (const slot of Object.keys(manualColors)) {
      if (manualColors[slot] && PP_SLOTS[slot]) out.push(slot);
    }
    return out;
  }
  const toks = String(player.position || '').split(',').map(t => t.trim().toUpperCase()).filter(Boolean);
  for (const tok of toks) {
    const slot = PP_TOKEN_TO_SLOT[tok];
    if (slot && !out.includes(slot) && out.length < PP_TIER_ORDER.length) out.push(slot);
  }
  return out;
}

// Order by minutes share when there is one, otherwise by the order the position
// string lists them. Whoever has the most minutes IS the primary — a player
// listed CF first but playing 60% at LW is a left winger, and the tier colours
// have to follow the same order or the pitch would contradict the text.
export function orderSlots(slots, pcts) {
  const withPct = (slots || []).filter(sl => pcts && pcts[sl] != null && pcts[sl] !== '');
  if (!withPct.length) return slots || [];
  return (slots || []).slice().sort((a, b) => {
    const pa = Number(pcts[a]); const pb = Number(pcts[b]);
    const va = isNaN(pa) ? -1 : pa; const vb = isNaN(pb) ? -1 : pb;
    return vb - va;
  });
}

export function positionPitchSvg(player, w, h, manualColors, pcts, heatmap, heatOpacity, shownSlots) {
  const slots = orderSlots((shownSlots && shownSlots.length)
    ? shownSlots : occupiedSlots(player, manualColors), pcts);
  const colourFor = (slot, i) => {
    if (manualColors && manualColors[slot]) return PP_TIERS[manualColors[slot]] || manualColors[slot];
    return PP_TIERS[PP_TIER_ORDER[Math.min(i, PP_TIER_ORDER.length - 1)]];
  };

  const VB = [320, 208];
  const GHOST = 'rgba(255,255,255,0.10)';
  // Markings sit ABOVE the heat and have to hold their own against a bright blob,
  // so they're drawn at 0.42 rather than the 0.26 that reads fine on an empty
  // pitch. Two weights: the boundary and halfway line carry the shape, the boxes
  // and arcs are furniture and stay a step back.
  const LINE = 'rgba(255,255,255,0.42)';
  const LINE_SOFT = 'rgba(255,255,255,0.30)';

  const discs = Object.keys(PP_SLOTS).map(slot => {
    const [x, y] = PP_SLOTS[slot];
    const i = slots.indexOf(slot);
    if (i < 0) return heatmap ? '' : `<circle cx="${x}" cy="${y}" r="3.6" fill="${GHOST}"/>`;
    const col = colourFor(slot, i);
    const pct = pcts && pcts[slot] != null && pcts[slot] !== '' ? Number(pcts[slot]) : null;
    // The share IS the disc size. A number chip under every disc was a second
    // label competing with the position code for the same 40px, and the reader
    // has to do the comparing anyway — area does it for them at a glance.
    // 13 at 0% up to 23 at 100%, so even a 5% cameo still holds a readable code.
    const r = pct == null ? 18 : 13 + (Math.max(0, Math.min(100, pct)) / 100) * 10;
    const fs = Math.max(9, Math.min(13, r * 0.68));
    // No ring: a dark stroke round a bright disc on a dark pitch drew a halo and
    // made every position look outlined rather than placed. The drop shadow alone
    // gives the lift. Type down to 700 too — 800 at this size was heavier than
    // anything else on the card.
    return `
      <circle cx="${x}" cy="${y}" r="${r.toFixed(1)}" fill="${col}" filter="url(#ppShadow)"/>
      <text x="${x}" y="${y + fs * 0.35}" text-anchor="middle" font-family="Montserrat,sans-serif"
            font-size="${fs.toFixed(1)}" font-weight="700" fill="#07090f">${slot}</text>`;
  }).join('');

  // Heat under the markings, clipped to the pitch, deliberately faint: a backdrop
  // saying "he operates here", not a chart to be read off.
  const heatLayer = heatmap ? `
      <image href="${heatmap}" x="4" y="4" width="312" height="200"
             preserveAspectRatio="none" opacity="${heatOpacity}" clip-path="url(#ppClip)"/>` : '';

  return `<svg width="${w}" height="${h}" viewBox="0 0 ${VB[0]} ${VB[1]}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <clipPath id="ppClip"><rect x="4" y="4" width="312" height="200" rx="8"/></clipPath>
        <filter id="ppShadow" x="-50%" y="-50%" width="200%" height="200%">
          <feDropShadow dx="0" dy="1.5" stdDeviation="1.6" flood-color="#000" flood-opacity="0.45"/>
        </filter>
        <linearGradient id="ppTurf" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="rgba(255,255,255,0.075)"/>
          <stop offset="100%" stop-color="rgba(255,255,255,0.025)"/>
        </linearGradient>
      </defs>

      <rect x="4" y="4" width="312" height="200" rx="8" fill="url(#ppTurf)"/>
      ${heatLayer}

      <g fill="none" stroke="${LINE}" stroke-width="1.6">
        <rect x="4" y="4" width="312" height="200" rx="8"/>
        <line x1="160" y1="4" x2="160" y2="204"/>
      </g>
      <g fill="none" stroke="${LINE_SOFT}" stroke-width="1.4">
        <circle cx="160" cy="104" r="31"/>
        <rect x="4" y="49" width="54" height="110"/>
        <rect x="262" y="49" width="54" height="110"/>
        <rect x="4" y="79" width="20" height="50"/>
        <rect x="296" y="79" width="20" height="50"/>
        <path d="M 58 87 A 22 22 0 0 1 58 121"/>
        <path d="M 262 87 A 22 22 0 0 0 262 121"/>
        <path d="M 4 14 A 10 10 0 0 0 14 4"/>
        <path d="M 306 4 A 10 10 0 0 0 316 14"/>
        <path d="M 4 194 A 10 10 0 0 1 14 204"/>
        <path d="M 316 194 A 10 10 0 0 0 306 204"/>
      </g>
      <g fill="${LINE_SOFT}">
        <circle cx="160" cy="104" r="2.4"/>
        <circle cx="40" cy="104" r="2.2"/>
        <circle cx="280" cy="104" r="2.2"/>
      </g>
      ${discs}
    </svg>`;
}

function hexToRgb(hex) {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map(c => c + c).join('') : h, 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}
// Blend a bright accent color toward black so it stays dark/moody enough for
// white text and matches the card's existing visual weight, instead of using
// the raw saturated color as a full-width header background.
function darkenHex(hex, blackAmt) {
  const { r, g, b } = hexToRgb(hex);
  const nr = Math.round(r * (1 - blackAmt));
  const ng = Math.round(g * (1 - blackAmt));
  const nb = Math.round(b * (1 - blackAmt));
  return `rgb(${nr},${ng},${nb})`;
}
const ACCENT_PINK = '#ff66c4';
const LABEL_COL   = '#e8eef8';
const BAR_RED     = 'rgb(199,54,60)';
const BAR_GOLD    = 'rgb(240,197,106)';
const BAR_GREEN   = 'rgb(61,166,91)';

const APP_ROLES = {
  GK:  ['Shot Stopper GK','Ball Playing GK','Sweeper GK'],
  CB:  ['Ball Playing CB','Wide CB','Box Defender'],
  FB:  ['Build Up FB','Attacking FB','Defensive FB'],
  CM:  ['Deep Playmaker CM','Advanced Playmaker CM','Defensive CM','Defensive','Defensive DM','Ball Carrying CM','Box to Box CM','Goal Threat CM'],
  ATT: ['Playmaker ATT','Goal Threat ATT','Ball Carrier ATT','Wide Creator ATT'],
  CF:  ['Target Man CF','Goal Threat CF','Link Up CF','False 9 CF'],
};
// Matches PlayerScoutingCard.js's TREND_ROLES exactly — same whitelist as
// APP_ROLES for every position EXCEPT CF, which is deliberately narrowed so
// Target Man / False-9 roles can never be picked as a CF's "best role" (a
// target man's aerial score topping out a trend line would be misleading).
const TREND_ROLES = {
  ...APP_ROLES,
  CF: ['Goal Threat CF', 'Link Up CF'],
};
export const TOKEN_TO_POS_KEY = {
  GK:'GK', CB:'CB', LCB:'CB', RCB:'CB',
  LB:'FB', RB:'FB', LWB:'FB', RWB:'FB',
  DMF:'CM', LDMF:'CM', RDMF:'CM', LCMF:'CM', RCMF:'CM',
  AMF:'ATT', LAMF:'ATT', LW:'ATT', LWF:'ATT', RAMF:'ATT', RW:'ATT', RWF:'ATT',
  CF:'CF',
};
const ROLE_DISPLAY_NAMES = {
  'Deep Playmaker CM': 'Deep Playmaker',
  'Advanced Playmaker CM': 'Adv. Playmaker CM',
};
export const METRIC_LABEL_MAP = {
  'Crosses per 90':'Crosses','Crosses':'Crosses',
  'Accurate crosses, %':'Crossing Accuracy %','Crossing accuracy':'Crossing Accuracy %',
  'Non-penalty goals per 90':'Goals: Non-Penalty','Non-penalty goals':'Goals: Non-Penalty',
  'xG per 90':'xG','xG':'xG',
  'xA per 90':'Expected Assists','xA':'Expected Assists',
  'Offensive duels per 90':'Offensive Duels','Offensive duels':'Offensive Duels',
  'Offensive duels won, %':'Offensive Duel Success %',
  'Progressive runs per 90':'Progressive Runs','Progressive runs':'Progressive Runs',
  'Shots per 90':'Shots','Shots':'Shots',
  'Touches in box per 90':'Touches in Opposition Box','Touches in box':'Touches in Opposition Box',
  'Shots on target, %':'Shooting Accuracy %',
  'Aerial duels per 90':'Aerial Duels','Aerial duels':'Aerial Duels',
  'Aerial duels won, %':'Aerial Duel Success %',
  'Defensive duels per 90':'Defensive Duels','Defensive duels':'Defensive Duels',
  'Defensive duels won, %':'Defensive Duel Success %',
  'Shots blocked per 90':'Shots Blocked','Shots blocked':'Shots Blocked',
  'PAdj Interceptions':'PAdj. Interceptions','PAdj. Interceptions':'PAdj. Interceptions',
  'Deep completions per 90':'Deep Completions','Deep completions':'Deep Completions',
  'Dribbles per 90':'Dribbles','Dribbles':'Dribbles',
  'Successful dribbles, %':'Dribbling Success %',
  'Forward passes per 90':'Forward Passes','Forward passes':'Forward Passes',
  'Accurate forward passes, %':'Forward Passing %',
  'Key passes per 90':'Key Passes','Key passes':'Key Passes',
  'Long passes per 90':'Long Passes','Long passes':'Long Passes',
  'Accurate long passes, %':'Long Passing %',
  'Passes per 90':'Passes','Passes':'Passes',
  'Accurate passes, %':'Passing %',
  'Passes to final third per 90':'Passes to Final 3rd','Passes to final third':'Passes to Final 3rd',
  'Accurate passes to final third, %':'Passes to Final 3rd %',
  'Passes to penalty area per 90':'Passes to Penalty Area','Passes to penalty area':'Passes to Penalty Area',
  'Accurate passes to penalty area, %':'Passes to Penalty Area %',
  'Progressive passes per 90':'Progressive Passes','Progressive passes':'Progressive Passes',
  'Accurate progressive passes, %':'Progressive Passing %',
  'Smart passes per 90':'Smart Passes','Smart passes':'Smart Passes',
  ...METRIC_DISPLAY,
};
export const POSITION_LABELS = {
  'GK':'Goalkeeper (GK)',
  'RB':'Right Back (RB)', 'RWB':'Right Wingback (RWB)',
  'LCB':'Centre Back (CB)', 'CB':'Centre Back (CB)', 'RCB':'Centre Back (CB)',
  'LB':'Left Back (LB)', 'LWB':'Left Wingback (LWB)',
  'DMF':'Defensive Midfielder (DM)', 'LDMF':'Defensive Midfielder (DM)', 'RDMF':'Defensive Midfielder (DM)',
  'LCMF':'Central Midfielder (CM)', 'RCMF':'Central Midfielder (CM)',
  'AMF':'Attacking Midfielder (AM)',
  'RAMF':'Right Winger (RW)', 'RWF':'Right Winger (RW)', 'RW':'Right Winger (RW)',
  'LAMF':'Left Winger (LW)', 'LWF':'Left Winger (LW)', 'LW':'Left Winger (LW)',
  'CF':'Striker (CF)',
};
const TEAM_PLACEHOLDER = {
  possession: 54, verticality: 47, pressing: 61, attack: 58, passing: 66,
};


const MONTSERRAT_EMBED_CSS = '@font-face{font-family:\'Montserrat\';font-style:normal;font-weight:400;font-display:block;src:url(data:font/woff2;base64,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) format(\'woff2\');}@font-face{font-family:\'Montserrat\';font-style:normal;font-weight:500;font-display:block;src:url(data:font/woff2;base64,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) format(\'woff2\');}@font-face{font-family:\'Montserrat\';font-style:normal;font-weight:600;font-display:block;src:url(data:font/woff2;base64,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) format(\'woff2\');}@font-face{font-family:\'Montserrat\';font-style:normal;font-weight:700;font-display:block;src:url(data:font/woff2;base64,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) format(\'woff2\');}@font-face{font-family:\'Montserrat\';font-style:normal;font-weight:900;font-display:block;src:url(data:font/woff2;base64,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) format(\'woff2\');}';


const COUNTRY_TO_ISO2 = {
  // Home nations / GB
  'England':'gb-eng','Scotland':'gb-sct','Wales':'gb-wls','Northern Ireland':'gb-nir',
  'Republic of Ireland':'ie','Ireland':'ie','Great Britain':'gb',
  // Western/Southern Europe
  'Spain':'es','Germany':'de','Italy':'it','France':'fr','Belgium':'be','Portugal':'pt','Greece':'gr',
  'Netherlands':'nl','Switzerland':'ch','Austria':'at','Luxembourg':'lu','Andorra':'ad',
  'Monaco':'mc','San Marino':'sm','Liechtenstein':'li','Malta':'mt','Cyprus':'cy','Gibraltar':'gi',
  // Nordics
  'Norway':'no','Sweden':'se','Denmark':'dk','Finland':'fi','Iceland':'is','Faroe Islands':'fo',
  // Central/Eastern Europe
  'Poland':'pl','Czech Republic':'cz','Czech':'cz','Slovakia':'sk','Hungary':'hu','Romania':'ro',
  'Bulgaria':'bg','Croatia':'hr','Serbia':'rs','Slovenia':'si','Bosnia and Herzegovina':'ba','Bosnia':'ba',
  'North Macedonia':'mk','Montenegro':'me','Albania':'al','Kosovo':'xk','Moldova':'md',
  'Ukraine':'ua','Belarus':'by','Russia':'ru','Latvia':'lv','Lithuania':'lt','Estonia':'ee',
  // Caucasus / Central Asia
  'Armenia':'am','Georgia':'ge','Azerbaijan':'az','Kazakhstan':'kz','Uzbekistan':'uz',
  'Kyrgyzstan':'kg','Tajikistan':'tj','Turkmenistan':'tm',
  // Turkey
  'Turkey':'tr','Türkiye':'tr','TÃ¼rkiye':'tr',
  // North America
  'United States':'us','USA':'us','Canada':'ca','Mexico':'mx',
  // Central America / Caribbean
  'Costa Rica':'cr','Panama':'pa','Honduras':'hn','Guatemala':'gt','El Salvador':'sv','Nicaragua':'ni',
  'Belize':'bz','Cuba':'cu','Haiti':'ht','Dominican Republic':'do','Jamaica':'jm','Bahamas':'bs',
  'Barbados':'bb','Trinidad and Tobago':'tt','Dominica':'dm','Grenada':'gd','St. Lucia':'lc',
  'St. Vincent and the Grenadines':'vc','St. Kitts and Nevis':'kn','Antigua and Barbuda':'ag',
  'Puerto Rico':'pr','Aruba':'aw','Curaçao':'cw','CuraÃ§ao':'cw','Sint Maarten':'sx','Saint Martin':'mf',
  'Bonaire':'bq','Guadeloupe':'gp','Martinique':'mq','Cayman Islands':'ky','Turks and Caicos Islands':'tc',
  'British Virgin Islands':'vg','US Virgin Islands':'vi','Montserrat':'ms',
  // South America
  'Brazil':'br','Argentina':'ar','Colombia':'co','Ecuador':'ec','Paraguay':'py','Uruguay':'uy',
  'Chile':'cl','Bolivia':'bo','Peru':'pe','Venezuela':'ve','Guyana':'gy','Suriname':'sr',
  'French Guiana':'gf',
  // North Africa / Middle East
  'Morocco':'ma','Algeria':'dz','Egypt':'eg','Tunisia':'tn','Libya':'ly','Sudan':'sd','South Sudan':'ss',
  'Israel':'il','Palestine':'ps','Jordan':'jo','Lebanon':'lb','Syria':'sy','Iraq':'iq','Iran':'ir',
  'Saudi Arabia':'sa','United Arab Emirates':'ae','UAE':'ae','Qatar':'qa','Bahrain':'bh','Kuwait':'kw',
  'Oman':'om','Yemen':'ye',
  // Sub-Saharan Africa
  'Nigeria':'ng','Cameroon':'cm','Senegal':'sn','Mali':'ml','Ghana':'gh',"Côte d'Ivoire":'ci',
  "CÃ´te d'Ivoire":'ci','Ivory Coast':'ci','Guinea-Bissau':'gw','Equatorial Guinea':'gq',
  'Congo':'cg','Congo DR':'cd','DR Congo':'cd','Gambia':'gm','Togo':'tg','Gabon':'ga',
  'Mauritania':'mr','Guinea':'gn','South Africa':'za','Zambia':'zm','Angola':'ao','Ethiopia':'et',
  'Comoros':'km','Kenya':'ke','Benin':'bj','Rwanda':'rw','Burundi':'bi','Botswana':'bw',
  'Central African Republic':'cf','Chad':'td','Uganda':'ug','Madagascar':'mg','Zimbabwe':'zw',
  'Lesotho':'ls','Eritrea':'er','Malawi':'mw','Sierra Leone':'sl','Liberia':'lr','Somalia':'so',
  'Djibouti':'dj','Mozambique':'mz','Namibia':'na','Tanzania':'tz','Zanzibar':'tz','Niger':'ne',
  'Burkina Faso':'bf','Seychelles':'sc','Mauritius':'mu','Cape Verde Islands':'cv','Cape Verde':'cv',
  'Eswatini':'sz',
  'São Tomé e Príncipe':'st','SÃ£o TomÃ© e PrÃ­ncipe':'st',
  // South/Central/East Asia
  'India':'in','Pakistan':'pk','Bangladesh':'bd','Sri Lanka':'lk','Nepal':'np','Bhutan':'bt',
  'Maldives':'mv','Afghanistan':'af','Myanmar':'mm','Cambodia':'kh','Laos':'la','Thailand':'th',
  'Vietnam':'vn','Philippines':'ph','Malaysia':'my','Singapore':'sg','Indonesia':'id','Mongolia':'mn',
  'Timor-Leste':'tl','Brunei Darussalam':'bn',
  // East Asia
  'Japan':'jp','Korea Republic':'kr','Korea':'kr','South Korea':'kr','Korea DPR':'kp','North Korea':'kp',
  'China':'cn','China PR':'cn','Chinese Taipei':'tw','Hong Kong':'hk','Macao':'mo',
  // Oceania / Pacific
  'Australia':'au','New Zealand':'nz','Fiji':'fj','Vanuatu':'vu','Papua New Guinea':'pg',
  'New Caledonia':'nc','Solomon Islands':'sb','Samoa':'ws','Tahiti':'pf','Guam':'gu',
  // Europe channel islands / small states
  'Isle of Man':'im','Jersey':'je','Guernsey':'gg','Réunion':'re','RÃ©union':'re','Bermuda':'bm',
  // Generic regions — intentionally no flag
  'Africa':'','Europe':'','Asia':'','World':'','N/C America':'','South America':'',
};
function countryToIso2(name) {
  if (!name) return '';
  return COUNTRY_TO_ISO2[String(name).trim()] || '';
}
function leagueToCountry(leagueName) {
  if (!leagueName) return '';
  return String(leagueName).replace(/\s+\d+\.?\s*$/, '').trim();
}

function truncateText(str, maxChars) {
  const s = String(str == null ? '' : str);
  return s.length > maxChars ? s.slice(0, maxChars - 1).trimEnd() + '…' : s;
}

// Mirrors the ESC-reason logic in PlayerCard.js exactly (same constants, same
// criteria) so QuickCard can say *why* a player is ESC eligible, not just that
// they are. Falls back gracefully to an empty list if allSeasonsSummary isn't present.
export function computeEscReasons(player) {
  const ESC_SEASONS = new Set(['2026-27','2025-26','2026','2025','2024-25','2024']);
  const HOME_NATIONS = new Set(['england','scotland','wales','ireland','northern ireland','republic of ireland']);
  const YOUTH_LEAGUES_GBE = new Set(['Sweden 4.','Switzerland 4.','Ukraine 3.','Brazil 4.','Czech 3.','Denmark 4.','Germany 5.','Germany 6.','Italy 5.','Portugal 4.','Serbia 3.','England 7.','England 8.','England 9.','England 10.']);
  const INTL_LEAGUES_GBE = new Set(['UEFA WC Qualifiers.','UEFA U21 Euros.','UEFA U19 Euros.','Asia WC Qualifiers.','AFCON.','AFCON U20.','AFCON U17.','AFCON Qualifiers.','S.America Qualifiers.','U20 World Cup.','U17 World Cup.','FIFA World Cup.']);
  const CONT_BAND = {'Champions League.':1,'Europa League.':2,'Conference League.':2,'Copa Libertadores.':2,'Club World Cup.':2,'Asia Champions League.':3,'Africa Champions League.':3};
  const CONT_ESC_ONLY = new Set(['Champions League Qualifiers.','Europa League Qualifiers.','Conference League Qualifiers.','UEFA Youth League.','U20 Copa.']);

  const birth = (player.birthCountry || '').toLowerCase();
  const passport = (player.passportCountries || '').toLowerCase();
  const homeNation = [...HOME_NATIONS].some(n => birth.includes(n) || passport.includes(n));
  const allS = player.allSeasonsSummary || [];

  return [
    homeNation && 'Home nation',
    allS.some(s => (CONT_BAND[s.l] || CONT_ESC_ONLY.has(s.l)) && (s.mins || 0) >= 1) && 'Continental history',
    allS.some(s => INTL_LEAGUES_GBE.has(s.l) && (s.mins || 0) >= 1) && 'International history',
    allS.some(s => YOUTH_LEAGUES_GBE.has(s.l) && (s.m || 0) >= 5) && 'Youth league (5+ games)',
    allS.filter(s => ESC_SEASONS.has(s.s) && (GBE_LEAGUE_BANDS[s.l] || 6) <= 5).reduce((sum, s) => sum + (s.m || 0), 0) >= 5 && '5+ games Band 1-5',
  ].filter(Boolean);
}

function interp(a, b, t) { return [0,1,2].map(i => Math.round(a[i]+(b[i]-a[i])*t)); }
function parseRgb(s) { return s.match(/\d+/g).map(Number); }
export function barColor(pct) {
  const t = Math.max(0, Math.min(1, pct/100));
  const RED = parseRgb(BAR_RED), GOLD = parseRgb(BAR_GOLD), GREEN = parseRgb(BAR_GREEN);
  const rgb = t <= 0.5 ? interp(RED,GOLD,t/0.5) : interp(GOLD,GREEN,(t-0.5)/0.5);
  return `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
}
export function scoreTierColor(score) {
  const v = Number(score);
  if (isNaN(v)) return '#a3a3a3';
  if (v >= 79) return '#00bf63';
  if (v >= 67) return '#7ed957';
  if (v >= 55) return '#c1ff72';
  if (v >= 43) return '#ffde59';
  if (v >= 34) return '#ffbd59';
  if (v >= 25) return '#ff914d';
  return '#ff3131';
}
export function pillColor(score) {
  const v = Number(score);
  if (isNaN(v)) return { bg: '#3a4458', fg: '#dbe1ee' };
  if (v >= 85) return { bg: '#fbc701', fg: '#07090f' }; // gold
  if (v >= 77) return { bg: '#004aad', fg: '#ffffff' };
  if (v >= 72) return { bg: '#00bf63', fg: '#ffffff' };
  if (v >= 66) return { bg: '#d9d9d9', fg: '#07090f' };
  if (v >= 60) return { bg: '#a3a3a3', fg: '#07090f' };
  if (v >= 54) return { bg: '#f18c31', fg: '#07090f' };
  return { bg: '#bd6742', fg: '#ffffff' };
}
export function cmToFeet(cm) {
  if (!cm || isNaN(cm)) return null;
  const totalInches = Math.round(Number(cm) / 2.54);
  const feet = Math.floor(totalInches / 12);
  const inches = totalInches % 12;
  return `${feet}'${inches}"`;
}
export function barRow(label, pct, rawVal, rowH = 18, extraGap = 0) {
  const p = Math.max(0, Math.min(100, pct || 0));
  const bc = barColor(p);
  const barH = Math.max(13, Math.round(rowH * 0.95));
  return `
    <div style="display:flex;align-items:center;height:${rowH}px;margin-bottom:${1+extraGap}px;">
      <div style="width:188px;flex-shrink:0;font-size:12px;font-weight:600;color:${LABEL_COL};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${label}</div>
      <div style="flex:1;position:relative;height:${barH}px;background:#1b2636;border-radius:2px;">
        <div style="position:relative;height:100%;width:${p}%;background:${bc};border-radius:2px;">
          ${rawVal != null ? `<span style="position:absolute;left:4px;top:50%;transform:translateY(-50%);font-size:9px;color:#0b0b0b;font-weight:600;white-space:nowrap;">${rawVal}</span>` : ''}
        </div>
        <div style="position:absolute;left:50%;top:0;width:2px;height:100%;background:repeating-linear-gradient(to bottom, rgba(255,255,255,.95) 0 4px, transparent 4px 7px);"></div>
      </div>
    </div>`;
}

// ─── Lollipop chart for ALL role scores ──────────────────────────────────────
export function rolesDotsSvg(sortedRoles, w = 880, rowH = 56) {
  if (!sortedRoles.length) return '';
  const labelW = 280;
  const numDots = 10;
  const dotR = 13;
  const dotsAreaW = w - labelW - 50;
  const dotSpacing = (dotsAreaW - dotR * 2) / (numDots - 1);
  const h = sortedRoles.length * rowH + 6;

  const rows = sortedRoles.map(([role, score], i) => {
    const sc = Math.round(score);
    const filled = Math.max(0, Math.min(numDots, Math.round(sc / 10)));
    const col = scoreTierColor(sc);
    const disp = ROLE_DISPLAY_NAMES[role] || role;
    const labelTrunc = disp.length > 24 ? disp.slice(0, 23) + '…' : disp;
    const y = i * rowH + rowH / 2 + 4;

    const dots = Array.from({length: numDots}, (_, d) => {
      const cx = labelW + dotR + d * dotSpacing;
      const isFilled = d < filled;
      return isFilled
        ? `<circle cx="${cx}" cy="${y}" r="${dotR}" fill="${col}"/>`
        : `<circle cx="${cx}" cy="${y}" r="${dotR}" fill="none" stroke="${col}" stroke-width="2" opacity="0.5"/>`;
    }).join('');

    return `
      <text x="0" y="${y + 6}" font-family="Montserrat,sans-serif" font-size="21" font-weight="700" fill="#c8d2e0">${labelTrunc}</text>
      <text x="${labelW + dotR + (numDots-1)*dotSpacing + dotR + 18}" y="${y + 6}" font-family="Montserrat,sans-serif" font-size="20" font-weight="800" fill="${col}">${sc}</text>
      ${dots}
    `;
  }).join('');

  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg">${rows}</svg>`;
}

// ─── Pentagon radar for team identity (placeholder data) ────────────────────
function teamRadarSvg(values, size = 290) {
  const labels = ['Possession', 'Verticality', 'Pressing', 'Attack', 'Passing'];
  const keys = ['possession', 'verticality', 'pressing', 'attack', 'passing'];
  const cx = size / 2, cy = size / 2 - 6;
  const R = size * 0.34;
  const N = 5;
  const angle = (i) => -Math.PI / 2 + (i * 2 * Math.PI) / N;

  const ringPts = (r) => keys.map((_, i) => {
    const a = angle(i);
    return `${cx + r * Math.cos(a)},${cy + r * Math.sin(a)}`;
  }).join(' ');

  const rings = [0.25, 0.5, 0.75, 1].map(f =>
    `<polygon points="${ringPts(R * f)}" fill="none" stroke="#1e2a3e" stroke-width="1"/>`
  ).join('');

  const spokes = keys.map((_, i) => {
    const a = angle(i);
    return `<line x1="${cx}" y1="${cy}" x2="${cx + R * Math.cos(a)}" y2="${cy + R * Math.sin(a)}" stroke="#1e2a3e" stroke-width="1"/>`;
  }).join('');

  const dataPts = keys.map((k, i) => {
    const a = angle(i);
    const v = Math.max(0, Math.min(100, values[k] || 50)) / 100;
    return `${cx + R * v * Math.cos(a)},${cy + R * v * Math.sin(a)}`;
  }).join(' ');

  const dots = keys.map((k, i) => {
    const a = angle(i);
    const v = Math.max(0, Math.min(100, values[k] || 50)) / 100;
    const x = cx + R * v * Math.cos(a);
    const y = cy + R * v * Math.sin(a);
    return `<circle cx="${x}" cy="${y}" r="4.5" fill="#a78bfa" stroke="#07090f" stroke-width="1.5"/>`;
  }).join('');

  const labelEls = keys.map((k, i) => {
    const a = angle(i);
    const lr = R + 26;
    const x = cx + lr * Math.cos(a);
    const y = cy + lr * Math.sin(a);
    const v = values[k] || 50;
    return `<text x="${x}" y="${y - 6}" font-family="Montserrat,sans-serif" font-size="13" font-weight="700" fill="#c8d2e0" text-anchor="middle">${labels[i]}</text>
            <text x="${x}" y="${y + 10}" font-family="Montserrat,sans-serif" font-size="14" font-weight="900" fill="#a78bfa" text-anchor="middle">${v}</text>`;
  }).join('');

  return `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" xmlns="http://www.w3.org/2000/svg">
    ${rings}
    ${spokes}
    <polygon points="${dataPts}" fill="rgba(167,139,250,0.22)" stroke="#a78bfa" stroke-width="2"/>
    ${dots}
    ${labelEls}
  </svg>`;
}

let _montserratEmbedPromise = null;
function ensureMontserratEmbedded() {
  if (_montserratEmbedPromise) return _montserratEmbedPromise;
  _montserratEmbedPromise = (async () => {
    if (!document.getElementById('qc-montserrat-embed')) {
      const style = document.createElement('style');
      style.id = 'qc-montserrat-embed';
      style.textContent = MONTSERRAT_EMBED_CSS;
      document.head.appendChild(style);
    }
    try {
      await Promise.all([400, 500, 600, 700, 900].map(w => document.fonts.load(`${w} 16px Montserrat`)));
      await document.fonts.ready;
    } catch (e) { /* non-fatal */ }
  })();
  return _montserratEmbedPromise;
}


// Same strings computeEscReasons() produces, so a manually picked reason reads
// identically to a detected one.
export const ESC_REASON_OPTIONS = [
  'Home nation',
  'Continental history',
  'International history',
  'Youth league (5+ games)',
  '5+ games Band 1-5',
  'Exceptional talent panel',
];

export function gbeThresholdBar(label, val, max, w = 220) {
  const p = Math.max(0, Math.min(100, (val / max) * 100));
  const pass = val >= max * 0.5;
  return `
    <div style="display:flex;align-items:center;gap:9px;">
      <span style="width:15px;height:15px;border-radius:50%;flex-shrink:0;background:${pass?'#dbe1ee':'transparent'};border:1.5px solid ${pass?'#dbe1ee':'#3a4458'};display:flex;align-items:center;justify-content:center;flex-shrink:0;">
        ${pass ? `<span style="color:#07090f;font-size:10px;font-weight:900;line-height:1;">&#10003;</span>` : ''}
      </span>
      <span style="width:118px;flex-shrink:0;font-size:13px;font-weight:600;color:#9aa3b8;">${label}</span>
      <span style="flex:1;position:relative;height:7px;background:#1b2636;border-radius:2px;">
        <span style="position:absolute;left:0;top:0;height:100%;width:${p}%;background:#dbe1ee;border-radius:2px;opacity:0.7;"></span>
      </span>
      <span style="width:50px;text-align:right;flex-shrink:0;font-size:13px;font-weight:700;color:#dbe1ee;">${val}/${max}</span>
    </div>`;
}

// The real GBE panel — same computation and markup as the Quick Card's own
// "GBE Calculation" box (Domestic Apps/Continental/League Band/Finish+Prog
// bars, total points, PASS/FAIL, Home Nation/Exceptions Panel/ESC notes),
// pulled out so a read-only companion view (FollowUpPage.js) can
// show the exact same breakdown instead of a second, simplified copy of it.
// Skips Quick Card's manual.gbeOv per-field override layer (editor-only,
// not relevant to a read-only view) and reads straight off the player's own
// pipeline fields, same fallback formulas as the Quick Card uses untouched.
export function gbePanelHtml(player, w = 390, { bordered = true } = {}) {
  const band = Number.isFinite(player.gbeBand) ? player.gbeBand : 6;
  const domPts = player.gbeDomPts ?? 0;
  const contPts = player.gbeContPts ?? 0;
  const lqPts = player.gbeLqPts ?? [12, 10, 8, 6, 4, 2][Math.max(0, Math.min(5, band - 1))];
  const finishPts = player.gbeFinishPts ?? 0;
  const progPts = player.gbeProgPts ?? 0;
  const gbeTotal = player.gbeTotal ?? (domPts + contPts + lqPts + finishPts + progPts);
  const HOME_NATIONS = new Set(['england', 'scotland', 'wales', 'ireland', 'northern ireland', 'republic of ireland']);
  const birthLower = (player.birthCountry || '').toLowerCase();
  const passportLower = (player.passportCountries || '').toLowerCase();
  const isHomeNation = [...HOME_NATIONS].some(n => birthLower.includes(n) || passportLower.includes(n));
  const gbePass = isHomeNation || gbeTotal >= 15;
  const gbeStatus = gbePass ? 'PASS' : 'FAIL';
  const gbePanelEligible = !gbePass && gbeTotal >= 10;
  const gbeEscEligible = !gbePass && gbeTotal < 10 && !!player.escEligible;
  const escReasons = gbeEscEligible ? computeEscReasons(player) : [];
  const gbeColor = gbePass ? '#3da65b' : gbePanelEligible ? '#f0a637' : '#c7363c';

  const pad = bordered ? 24 : 0;
  const innerW = w - pad * 2;
  const outer = bordered
    ? `width:${w}px;box-sizing:border-box;background:rgba(255,255,255,0.05);border:1px solid rgba(255,255,255,0.10);border-radius:12px;padding:20px ${pad}px;`
    : `width:${w}px;box-sizing:border-box;`;
  return `<div style="${outer}">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:18px;">
        <span style="flex:1;min-width:0;font-size:15px;font-weight:700;color:#9aa3b8;text-transform:uppercase;letter-spacing:.04em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">GBE Calculation</span>
        <div style="display:flex;align-items:center;gap:10px;flex-shrink:0;">
          <span style="font-size:19px;font-weight:800;color:#fff;white-space:nowrap;">${gbeTotal} pts</span>
          <span style="font-size:16px;font-weight:800;color:${gbeColor};background:${gbeColor}22;border:1px solid ${gbeColor};border-radius:6px;padding:5px 14px;white-space:nowrap;flex-shrink:0;">${gbeStatus}</span>
        </div>
      </div>
      <div style="display:flex;flex-direction:column;gap:11px;">
        ${gbeThresholdBar('Domestic Apps', domPts, 12, innerW)}
        ${gbeThresholdBar('Continental', contPts, 8, innerW)}
        ${gbeThresholdBar('League Band', lqPts, 12, innerW)}
        ${gbeThresholdBar('Finish/Prog', finishPts + progPts, 10, innerW)}
      </div>
      ${isHomeNation ? `<div style="margin-top:14px;font-size:12px;font-weight:600;color:#3da65b;border-top:1px solid rgba(61,166,91,0.2);padding-top:10px;">✓ Auto Pass — Home Nation</div>` : ''}
      ${gbePanelEligible ? `<div style="margin-top:14px;font-size:12px;font-weight:600;color:#f0c56a;border-top:1px solid rgba(240,197,106,0.2);padding-top:10px;">Eligible for GBE Exceptions Panel review</div>` : ''}
      ${gbeEscEligible ? `<div style="margin-top:14px;font-size:12px;font-weight:600;color:#f97316;border-top:1px solid rgba(249,115,22,0.2);padding-top:10px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">⚡ ESC Eligible${escReasons.length ? ` — ${escReasons[0]}` : ' — may qualify via exceptional talent panel'}</div>` : ''}
    </div>`;
}

// Season order matches PlayerCard.js's CareerTab — used to derive age-per-season
// offsets from player.sh (season history) the same way the full career chart does.
// Duplicates build_players.py's SEASON_ORDER (backend source of truth) — keep in sync
// each season transition, same as the lists in PlayerCard.js/PlayerScoutingCard.js.
const SEASON_ORDER = ['2018-19','2019-20','2020-21','2021-22','2022-23','2023-24','2024-25','2025-26','2026-27'];

// Season label -> the calendar year it ENDS in. '2024-25' -> 2025, '2025' -> 2025.
// SEASON_ORDER only lists split-year labels, so a calendar-year league (Brazil,
// USA, Scandinavia) returned indexOf === -1 for every season it had: the sort
// gave them all the same key 99 and the age offset was 0 for all of them, so a
// Brazilian's whole career plotted as a vertical stack at his current age. This
// derives the year from the label instead of looking it up in a fixed list, so
// both season shapes work and no list has to be maintained per season.
function seasonEndYearQC(sn) {
  const t = String(sn || '').trim();
  const m = t.match(/^(\d{4})\s*[-/]\s*(\d{2,4})$/);
  if (m) return m[2].length === 2 ? Number(m[1].slice(0, 2) + m[2]) : Number(m[2]);
  const y = t.match(/(\d{4})/);
  return y ? Number(y[1]) : null;
}

// Used to be its own hardcoded 72/68/61/57/54/50 ladder, numerically close to but
// never actually read from constants.js's SCORE_TIERS (its own header comment
// claimed it was "the" shared source — it wasn't). Now genuinely derived from it —
// a short graph-label key per tier (min:44 Non-League excluded, same as before;
// 'BNL' fallback below 50 unchanged) — so this can't drift from the real table again.
const TIER_KEY_BY_MIN = { 88:'WC', 81:'Elite', 77:'ExcPL', 72:'PL', 68:'T5L', 64:'Champ', 59:'L1', 55:'L2', 50:'NL' };
export const CAREER_LEAGUE_BANDS = SCORE_TIERS
  .filter(t => TIER_KEY_BY_MIN[t.min])
  .map(t => [TIER_KEY_BY_MIN[t.min], t.min]);
export const CAREER_BAND_NAMES = SCORE_TIERS
  .filter(t => TIER_KEY_BY_MIN[t.min])
  .reduce((acc, t) => ({ ...acc, [TIER_KEY_BY_MIN[t.min]]: t.label }), {});
export function scoreLeagueTier(score) {
  const v = Number(score);
  if (isNaN(v)) return null;
  for (const [key, min] of CAREER_LEAGUE_BANDS) {
    if (v >= min) return { key, name: CAREER_BAND_NAMES[key] };
  }
  return { key: 'BNL', name: 'Below National League' };
}

export function careerTrajectorySvg(player, w = 420, h = 284, showForecast = false, posKey = 'CF', useBestRole = false, scatterBands = false) {
  const currentAge = Number(player.age) || 25;

  const byS = {};
  (player.sh || []).forEach(hEntry => {
    if (hEntry.sc == null) return;
    if (!byS[hEntry.s] || hEntry.sc > byS[hEntry.s].sc) byS[hEntry.s] = hEntry;
  });
  const entries = Object.values(byS).filter(hEntry => hEntry.sc != null && !hEntry.displayOnly);
  // The reference season is the player's own most recent one, not a hardcoded
  // '2025-26' — that constant would have needed editing every summer anyway.
  const years = entries.map(e => seasonEndYearQC(e.s)).filter(y => y != null);
  const currentEnd = years.length ? Math.max(...years) : null;

  const rawHistory = entries
    .sort((a, b) => {
      const ya = seasonEndYearQC(a.s), yb = seasonEndYearQC(b.s);
      if (ya != null && yb != null) return ya - yb;
      const ai = SEASON_ORDER.indexOf(a.s), bi = SEASON_ORDER.indexOf(b.s);
      return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
    })
    .map(hEntry => {
      const y = seasonEndYearQC(hEntry.s);
      const offset = (y != null && currentEnd != null) ? y - currentEnd : 0;
      return { ...hEntry, age: currentAge + offset };
    });

  const sd = player.seasonsDetail || {};
  let history;
  if (useBestRole) {
    // Best-role-per-season — exact same logic as PlayerScoutingCard.js's trend
    // chart: for each season, take the highest role score among TREND_ROLES-
    // whitelisted roles for this position (e.g. CF excludes Target Man/False-9
    // so a target man's aerial score can't misleadingly drive the trend line).
    // Falls back to the season's own raw score if no role data exists for it.
    // Unlike the cumulative mode, this is NOT minutes-weighted and the final
    // point isn't pinned to careerScore — each point is just that season's own
    // best-role figure, matching the scoutcard's per-season (not running-average) approach.
    const validRoles = TREND_ROLES[posKey] || [];
    history = rawHistory.map(h => {
      const seasonRoles = (sd[h.s] || {}).roles || {};
      const bestRoleEntry = Object.entries(seasonRoles)
        .filter(([role]) => validRoles.length === 0 || validRoles.includes(role))
        .sort((a, b) => b[1] - a[1])[0];
      const sc = bestRoleEntry ? Math.round(bestRoleEntry[1]) : Math.round(h.sc);
      return { ...h, sc };
    });
  } else {
    // Cumulative (minutes-weighted running average) scoring, matching PlayerCard.js's
    // CareerTab exactly — each point is the weighted average of every season up to and
    // including it, not the raw isolated season score. Final point pins to player.careerScore.
    history = rawHistory.map((h, idx) => {
      const isLast = idx === rawHistory.length - 1;
      if (isLast && player.careerScore != null) return { ...h, sc: player.careerScore };
      const subset = rawHistory.slice(0, idx + 1);
      let totalMins = 0, weightedSum = 0;
      subset.forEach(hh => {
        const mins = (sd[hh.s] && sd[hh.s].minutes) ? sd[hh.s].minutes : 500;
        weightedSum += hh.sc * mins;
        totalMins += mins;
      });
      const cumScore = totalMins > 0 ? weightedSum / totalMins : h.sc;
      return { ...h, sc: Math.round(cumScore * 10) / 10 };
    });
  }

  if (history.length < 1) {
    return `<div style="font-size:13px;color:#5e6678;padding:6px 0;">Not enough season history.</div>`;
  }
  const isSmallSample = history.length === 1;

  const pad = { t: 18, r: 16, b: 26, l: 16 };
  const pw = w - pad.l - pad.r, ph = h - pad.t - pad.b;

  const last = history[history.length - 1];
  const hasForecast = showForecast && player.potentialScore != null;
  const peakAge = hasForecast ? (player.estPeakAge && player.estPeakAge > last.age ? player.estPeakAge : last.age + 2) : null;

  // League score bands — now genuinely constants.js's SCORE_TIERS (via
  // CAREER_LEAGUE_BANDS above), not a hand-typed approximation of it.
  // `scatterBands` used to splice in a 63/61 override to match ScatterChart's
  // old display-only split — Version R's table already has real tiers at 64
  // and 68 (a 4-point gap, not the old 6-point 61-67 gap that override existed
  // to fill), so there's nothing left to override. Parameter kept for call-site
  // compatibility; it's now a no-op so this graph's line and its own badge
  // (scoreLeagueTier) can never show two different Championship cutoffs again.
  const LEAGUE_BANDS = CAREER_LEAGUE_BANDS;
  // Quality-tier bands — used INSTEAD of LEAGUE_BANDS when in best-role mode.
  // Role scores aren't calibrated against league-tier thresholds the same way
  // cumulative career scores are, so PL/Champ/L1 labels would be a category
  // mismatch there; generic quality tiers are the right reference instead.
  const QUALITY_BANDS = [
    ['Elite', 90], ['Excellent', 80], ['Very Good', 70], ['Good', 60], ['Average', 46], ['Poor', 38],
  ];

  const scores = history.map(p => p.sc);
  // Axis range is driven by the player's actual scores only (not forced to include
  // every band) — a player like Saka who's never below 72 has no business showing
  // L1/L2/NL lines. Bands are then filtered to whichever fall inside that range,
  // so only the tiers actually relevant to this player's career show up.
  const minS = Math.min(...scores) - 4;
  const maxS = Math.max(...scores, ...(hasForecast ? [player.potentialScore] : [])) + 4;
  const activeBands = useBestRole ? QUALITY_BANDS : LEAGUE_BANDS;
  const relevantBands = activeBands.filter(([, v]) => v >= minS && v <= maxS);
  const ages = history.map(p => p.age);
  const minA = Math.min(...ages);
  const maxA = Math.max(...ages, ...(hasForecast ? [peakAge] : []));
  // Band labels sit at the right edge (x = pad.l+pw) — reserve that rightmost slice
  // exclusively for label text so plotted points/dots never physically overlap them,
  // no matter what score or age they land on. Quality labels ("Very Good",
  // "Excellent") are longer than league codes ("PL","L1"), so reserve more room.
  const DATA_X_FRACTION = useBestRole ? 0.72 : 0.82;
  const dataW = pw * DATA_X_FRACTION;
  const xS = a => pad.l + (maxA === minA ? dataW / 2 : ((a - minA) / (maxA - minA)) * dataW);
  const yS = v => pad.t + ph - ((v - minS) / (maxS - minS || 1)) * ph;

  const linePts = history.map(p => `${xS(p.age).toFixed(1)},${yS(p.sc).toFixed(1)}`).join(' ');

  const forecastHtml = hasForecast ? (() => {
    const fScore = Math.min(player.potentialScore, maxS - 1);
    const lx = xS(last.age), ly = yS(last.sc);
    const fx = Math.min(xS(peakAge), pad.l + dataW - 6), fy = yS(fScore);
    return `
      <line x1="${lx.toFixed(1)}" y1="${ly.toFixed(1)}" x2="${fx.toFixed(1)}" y2="${fy.toFixed(1)}" stroke="#22c55e" stroke-width="2" stroke-dasharray="6,4" stroke-linecap="round"/>
      <circle cx="${fx.toFixed(1)}" cy="${fy.toFixed(1)}" r="5" fill="#22c55e" stroke="#07090f" stroke-width="1.5"/>
      <text x="${fx.toFixed(1)}" y="${(fy - 11).toFixed(1)}" font-family="Montserrat,sans-serif" font-size="11" font-weight="700" fill="#22c55e" text-anchor="middle">Pot ${fScore.toFixed(0)}</text>
      <text x="${fx.toFixed(1)}" y="${(pad.t + ph + 17).toFixed(1)}" font-family="Montserrat,sans-serif" font-size="10" font-weight="600" fill="#22c55e" text-anchor="middle">${Math.round(peakAge)}</text>`;
  })() : '';

  const bandLines = relevantBands
    .map(([label, val]) => {
      const y = yS(val);
      return `
        <line x1="${pad.l}" y1="${y.toFixed(1)}" x2="${pad.l + pw}" y2="${y.toFixed(1)}" stroke="rgba(255,255,255,0.15)" stroke-width="1" stroke-dasharray="3,3"/>
        <text x="${(pad.l + pw - 3).toFixed(1)}" y="${(y - 3).toFixed(1)}" font-family="Montserrat,sans-serif" font-size="${useBestRole ? 8 : 9}" font-weight="700" fill="rgba(255,255,255,0.4)" text-anchor="end">${label}</text>`;
    }).join('');

  const dots = history.map(p => {
    const cx = xS(p.age), cy = yS(p.sc);
    const col = scoreTierColor(p.sc);
    return `
      <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="5" fill="${col}" stroke="#07090f" stroke-width="1.5"/>
      <text x="${cx.toFixed(1)}" y="${(cy - 11).toFixed(1)}" font-family="Montserrat,sans-serif" font-size="11" font-weight="700" fill="${col}" text-anchor="middle">${p.sc.toFixed(useBestRole ? 0 : 1)}</text>
      <text x="${cx.toFixed(1)}" y="${(pad.t + ph + 17).toFixed(1)}" font-family="Montserrat,sans-serif" font-size="10" font-weight="600" fill="#5e6678" text-anchor="middle">${Math.round(p.age)}</text>`;
  }).join('');

  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg">
    ${bandLines}
    <line x1="${pad.l}" y1="${pad.t + ph}" x2="${pad.l + pw}" y2="${pad.t + ph}" stroke="#1e2a3e" stroke-width="1"/>
    <polyline points="${linePts}" fill="none" stroke="#a78bfa" stroke-width="2.5"/>
    ${dots}
    ${forecastHtml}
    ${isSmallSample ? `<text x="${pad.l}" y="${pad.t - 6}" font-family="Montserrat,sans-serif" font-size="10" font-weight="600" fill="#5e6678" text-anchor="start">Small Sample</text>` : ''}
  </svg>`;
}

const SCOUT_STATUS_STYLES = {
  'High Priority': { bg: '#14532d', fg: '#bbf7d0', border: '#22c55e' },
  'Monitor':       { bg: 'rgba(134,239,172,0.15)', fg: '#86efac', border: '#4ade80' },
  'Database':      { bg: 'rgba(234,179,8,0.15)', fg: '#fde047', border: '#eab308' },
};

const PLACEHOLDER_ROLES = [
  ['Wide Creator', 84],
  ['Creative Playmaker', 79],
  ['Deep Playmaker', 62],
  ['Goal Scorer', 71],
  ['Dribbler', 88],
  ['Retention', 55],
];

// Team Context — 4 categories shown per position, drawn from the real 6-category
// system (Possession/Pressing/Attack/Defence/Passing/Quality) computed in
// build_players.py's compute_team_context(). Verticality intentionally dropped —
// it was placeholder-only and has no real backing metric.
export const POSITION_TEAM_CONTEXT_CATS = {
  GK:  ['Possession','Defence','Passing','Quality'],
  CB:  ['Possession','Defence','Passing','Quality'],
  FB:  ['Possession','Pressing','Attack','Quality'],
  CM:  ['Possession','Pressing','Passing','Quality'],
  ATT: ['Possession','Pressing','Attack','Quality'],
  CF:  ['Possession','Pressing','Attack','Quality'],
};
// Global Low/Avg/High calibration bands — 10th/50th/90th percentile of each
// composite score across all 10,660 team-seasons, from team_context_bands.json.
// Hardcoded rather than fetched at card-build time since these only change on a
// full pipeline rebuild — update this constant if build_players.py's printed
// bands ever change.
export const TEAM_CONTEXT_BANDS = {
  Possession: [12, 52, 93],
  Pressing:   [12, 52, 93],
  Attack:     [18, 52, 89],
  Defence:    [16, 52, 90],
  Passing:    [17, 52, 90],
  Quality:    [16, 52, 92],
};

// Exported for FollowUpPage.js's "style hexagons" block — same hex
// drawing, real `qcRoles` data instead of a second copy of this SVG.
export function rolesRankedSvgHtml(maxWidth = 408, roles = PLACEHOLDER_ROLES) {
  // Compact hexagons, closely packed, sized to sit inside a padded panel
  // alongside a career trajectory chart panel of the same width.
  const R = 11;
  const hex = (cx, cy, opacity, col) => {
    const pts = Array.from({length:6}, (_,i) => {
      const a = Math.PI/180 * (60*i - 30);
      return `${(cx + R*Math.cos(a)).toFixed(1)},${(cy + R*Math.sin(a)).toFixed(1)}`;
    }).join(' ');
    return `<polygon points="${pts}" fill="${col}" opacity="${opacity}" stroke="#07090f" stroke-width="1.5"/>`;
  };

  const rowH = 46;
  const labelW = 172;
  const numHex = 10;
  const W = R * 2;
  const hexGap = 1;
  const totalHexW = numHex * W + (numHex - 1) * hexGap;
  const rightPad = 6;
  const w = Math.min(maxWidth, labelW + totalHexW + rightPad);
  const h = roles.length * rowH + 8;

  const rows = roles.map(([disp, score], i) => {
    const sc = Math.round(score);
    const filled = Math.max(0, Math.min(numHex, Math.round(sc / 10)));
    const col = scoreTierColor(sc);
    const y = i * rowH + rowH / 2 + 4;
    const hexes = Array.from({length: numHex}, (_, d) => {
      const cx = labelW + d * (W + hexGap) + W/2;
      const isFilled = d < filled;
      const opacity = isFilled ? (1 - (d / numHex) * 0.4).toFixed(2) : 0.1;
      return hex(cx, y, opacity, isFilled ? col : '#dbe1ee');
    }).join('');
    return `
      <text x="0" y="${y+5}" font-family="Montserrat,sans-serif" font-size="15" font-weight="800" fill="#c8d2e0">${disp}</text>
      ${hexes}`;
  }).join('');

  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg">${rows}</svg>`;
}

export function teamRangeBarHtml(player, posKey, w = 560) {
  const cats = POSITION_TEAM_CONTEXT_CATS[posKey] || POSITION_TEAM_CONTEXT_CATS.CM;
  const tc = player.teamContext || {};
  // Skip any category the player's team data doesn't cover, rather than
  // fabricating a fallback number — cleaner than showing a fake "average" value.
  const TEAM_METRICS = cats
    .filter(cat => tc[cat] != null && TEAM_CONTEXT_BANDS[cat])
    .map(cat => {
      const [mn, av, mx] = TEAM_CONTEXT_BANDS[cat];
      return [cat, Math.round(tc[cat]), mn, mx, av];
    });
  const metricBars = TEAM_METRICS.map(([label, val, mn, mx, av]) => {
    const range = Math.max(1, mx - mn);
    const pVal = Math.max(2, Math.min(96, ((val - mn) / range) * 100));
    const pAvg = Math.max(2, Math.min(96, ((av  - mn) / range) * 100));
    const col = scoreTierColor(val);
    return `
      <div style="margin-bottom:11px;">
        <div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:5px;">
          <span style="font-size:15px;font-weight:700;color:#c8d2e0;">${label}</span>
          <span style="font-size:20px;font-weight:900;color:${col};">${val}</span>
        </div>
        <div style="position:relative;height:10px;background:#1b2636;border-radius:5px;margin-bottom:4px;">
          <div style="position:absolute;left:0;top:0;height:100%;width:100%;background:linear-gradient(to right,#c7363c,#f0c56a,#3da65b);border-radius:5px;opacity:0.3;"></div>
          <div style="position:absolute;top:-3px;left:${pAvg}%;width:2px;height:16px;background:#5e6678;transform:translateX(-50%);"></div>
          <div style="position:absolute;top:50%;left:${pVal}%;transform:translate(-50%,-50%);">
            <div style="width:16px;height:16px;border-radius:50%;background:${col};border:2.5px solid #07090f;"></div>
          </div>
        </div>
        <div style="display:flex;justify-content:space-between;font-size:10px;color:#3a4458;">
          <span>Low (${mn})</span><span>Avg (${av})</span><span>High (${mx})</span>
        </div>
      </div>`;
  }).join('');
  return metricBars || `<div style="font-size:13px;color:#5e6678;">No team data available.</div>`;
}

export function quickCardSeason(player, manual = {}) {
  const seasonsDetailObj = player.seasonsDetail || {};
  const seasonsDetailAllArr = player.seasonsDetailAll || [];
  const allSummary = player.allSeasonsSummary || [];
  // manual.seasonOverride is a "season||league" composite key (matching PlayerCard's
  // tab-selection pattern) so a player with two entries in the same season (e.g. a
  // January transfer, 25-26 at both Plzen and Pisa) can be resolved to the SPECIFIC
  // club selected, not just "whichever season string matches first". Falls back to
  // a plain season string for backwards compatibility if no "||" is present.
  const [ovSeason, ovLeague] = manual.seasonOverride ? manual.seasonOverride.split('||') : [null, null];
  // A picked season is honoured whenever the player has a row for it — including seasons
  // with only cup / international rows (no detail): those show their own stats with no
  // bars instead of silently switching to the latest season.
  const seasonOverrideValid = ovSeason
    && (allSummary.some(r => r.s === ovSeason) || seasonsDetailObj[ovSeason] !== undefined || seasonsDetailAllArr.some(r => r.season === ovSeason));
  // Default (no manual override): the newest summary row that actually has metrics
  // behind it, not just the newest row that EXISTS — a brand-new season can have a
  // display-only placeholder row (no minutes/score yet) before the player's first
  // qualifying match, which used to win by sitting at allSummary[0] regardless.
  // 2026-27 stays pickable via the manual override above; this only changes the
  // automatic default.
  const firstScoredSummary = allSummary.find(r => hasMetrics(seasonDetailExact(player, r.s, r.l)));
  const chosenSeasonKey = (seasonOverrideValid ? ovSeason : null)
    || (firstScoredSummary && firstScoredSummary.s)
    || (allSummary[0] && allSummary[0].s)
    || Object.keys(seasonsDetailObj).sort().reverse()[0];
  // No club picked (Default, or a season without a league): the app-wide default club.
  const chosenLeagueKey = (seasonOverrideValid ? (ovLeague || null) : null) || defaultSeasonLeague(player, chosenSeasonKey);
  // seasonsDetail[season] can only ever hold ONE club's data per season — duplicate
  // JSON keys for a player with two entries in the same season (e.g. a January
  // transfer) collapse to whichever was written last, which can silently show the
  // wrong club's stats or leave the card blank. seasonsDetailAll preserves every
  // season+club row undeduped; when a specific club was chosen via the season
  // override dropdown or the app-wide default club, match on season+league exactly; no
  // detail for that season + club (cup-only season) = no bars — never another season's
  // (the old Object.values(...)[0] fallback returned the OLDEST season's).
  const sd = seasonDetailExact(player, chosenSeasonKey, chosenLeagueKey) || {};
  const sdLeague = sd.league || chosenLeagueKey || player.league;
  // allSeasonsSummary[0] is NOT guaranteed to be the same season+club as `sd` above —
  // for loan players with two entries sharing a season string (e.g. parent club U21s
  // and the loan club), index 0 can silently pick the wrong one while sd correctly
  // resolves to the loan club via chosenSeasonKey. Match on season+league explicitly.
  const statsRow = allSummary.find(row => row.s === chosenSeasonKey && row.l === sdLeague)
    || allSummary.find(row => row.s === chosenSeasonKey)
    || allSummary[0]
    || {};
  return { seasonsDetailObj, seasonsDetailAllArr, allSummary, chosenSeasonKey, chosenLeagueKey, sd, sdLeague, statsRow };
}

export function buildQuickCardElement(player, players, manual = {}, physicalData = null) {
  // Season / club / stats-row choice: quickCardSeason (exported so the choice can be
  // checked for every player without building cards).
  const { seasonsDetailObj, seasonsDetailAllArr, allSummary, chosenSeasonKey, chosenLeagueKey, sd, sdLeague, statsRow } = quickCardSeason(player, manual);
  // Physical bottom-tile season: an explicit sidebar pick (manual.physSeason)
  // wins outright whenever it actually has physical.json coverage; with no
  // pick (or a pick that turns out to have none), default to the newest
  // season with any physical data at all — NOT necessarily chosenSeasonKey,
  // which is just whichever season the rest of the card happens to be
  // showing and may have no physical.json row of its own.
  let qcPhysSeason = null;
  const qcPhysRecord = (() => {
    if (!physicalData) return null;
    if (manual.physSeason) {
      const picked = physicalFor(physicalData, player.id, manual.physSeason);
      if (picked) { qcPhysSeason = manual.physSeason; return picked; }
    }
    for (const s of [...SEASON_ORDER].reverse()) {
      const r = physicalFor(physicalData, player.id, s);
      if (r) { qcPhysSeason = s; return r; }
    }
    return null;
  })();
  // Full labels (item 4), matching the profile/PNG physical section exactly —
  // not PHYSICAL_METRICS' own short column-header labels, which read fine in
  // a table but not as a standalone radar axis name. Same source
  // (CustomScatter.js's PHYSICAL_METRIC_LABEL) the profile/PNG already use,
  // not a third hand-copied label set. PHYSICAL_METRICS' order already
  // matches the profile/PNG's order, so no reordering needed.
  // "Same position / All outfield" (item 2) — own-league precomputed fields
  // by default (own position); All-outfield has no physical.json twin, so it
  // builds a live pool (same shared method PlayerCard/App.js use) scoped to
  // the player's own league + season bracket, every outfield position.
  const qcAllOutfield = !!manual.physAllOutfield;
  let qcGrade = qcPhysRecord?.athleticGrade ?? null;
  let qcArchetype = qcPhysRecord?.archetype ?? null;
  let qcPhysRows = qcPhysRecord ? PHYSICAL_METRICS.map(m => {
    const pct = qcPhysRecord[m.key + '_pct'];
    if (pct == null) return null;
    const norm = m.key.replace(/_/g, ' ').toLowerCase();
    return [PHYSICAL_METRIC_LABEL[norm] || m.short, pct];
  }).filter(Boolean) : [];
  let qcPoolLabel = null;
  if (qcAllOutfield && qcPhysRecord && player.roleKey) {
    const bracket = seasonBracket(qcPhysSeason);
    const leagueSet = player.league ? new Set([player.league]) : null;
    const pool = buildLivePool(players, physicalData, bracket, { allOutfield: true, leagueSet });
    const { grade, archetype } = liveGradeAndArchetype(pool, qcPhysRecord, player.roleKey);
    qcGrade = grade; qcArchetype = archetype;
    const { keys, pcts } = livePercentileRows(pool, qcPhysRecord);
    qcPhysRows = keys.map((k, i) => { const norm = k.replace(/_/g, ' ').toLowerCase(); return [PHYSICAL_METRIC_LABEL[norm] || k, pcts[i]]; });
    qcPoolLabel = benchmarkLabel({ mode: 'own', allOutfield: true, roleKey: player.roleKey, n: pool.n, ownLeague: player.league });
  }
  // club of the row shown: a picked season with no detail (cup-only) still names ITS club,
  // not the player's current one. Untruncated — needed for exact crest/map matching.
  const sdTeamFull = sd.team || (statsRow.team && statsRow.team !== 'nan' ? statsRow.team : '') || player.team;
  const sdTeam = truncateText(sdTeamFull, 16); // truncated — for display only
  // Resolve crest: use player.teamFotmobId only when sd resolved to the player's
  // CURRENT team; for a different club (e.g. two-club season, January transfer),
  // look up that club's own FotMob ID via TEAM_FOTMOB_MAP instead — otherwise the
  // crest silently shows whichever club player.teamFotmobId points to, regardless
  // of which club's stats/name are actually displayed. Same fix as PlayerScoutingCard.js.
  const _normTeam = (s) => s ? s.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\s+/g,' ').trim() : '';
  const crestId = sdTeamFull === player.team
    ? player.teamFotmobId
    : (TEAM_FOTMOB_MAP[sdTeamFull] || TEAM_FOTMOB_MAP[_normTeam(sdTeamFull)] || '');
  // Team identity override — a club picked from search replaces the displayed
  // club name, crest, league name and league flag, WITHOUT touching which
  // season's stats are shown. For players whose newest data row lags a real
  // transfer (signed in January, data still at the old club). pick.fotmobId is
  // carried from the picked club's own players, so the crest resolves even for
  // clubs TEAM_FOTMOB_MAP doesn't know; the map is the fallback.
  const pick = (manual.teamPick && manual.teamPick.team) ? manual.teamPick : null;
  const hdrTeamFull = pick ? pick.team : sdTeamFull;
  const hdrTeam = pick ? truncateText(hdrTeamFull, 16) : sdTeam;
  const hdrLeague = pick ? (pick.league || sdLeague) : sdLeague;
  const hdrCrestId = pick
    ? (pick.fotmobId || TEAM_FOTMOB_MAP[hdrTeamFull] || TEAM_FOTMOB_MAP[_normTeam(hdrTeamFull)] || '')
    : crestId;
  const hdrCrest = hdrCrestId ? `${CREST_BASE}${hdrCrestId}.png` : '';
  const teamTextLeft = 892;
  // This file already had a header-text offset: a boolean that jumped the block from
  // 892 to 912 for wide badges. It is now the 20 of a numeric nudge, so the same fix
  // is available at any distance and in either direction. A caller still passing the
  // boolean keeps its old shift exactly.
  const hdrTextPx = Number(manual.headerTextNudge);
  const hdrTextNudge = _hdrNudge(Number.isFinite(hdrTextPx) && hdrTextPx !== 0
    ? hdrTextPx : (manual.shiftTeamText ? 20 : 0));
  const badgeNudge = _hdrNudge(manual.badgeNudge);
  // uploaded > checked real photo / silhouette (resolved before download) > real photo URL
  const photo = manual.uploadedPhotoDataUrl || manual.resolvedPhotoUrl || photoUrl(player.name, player.team);
  const groups = sd.g || {};
  const cardFoot = manual.footOverride || player.foot; // Foot editor ('left'|'right'|'both') or the data
  // Team Context follows whatever season+club is selected at the top, exactly as
  // PlayerPager does: the selected season row's stored teamContext wins, and the
  // player's current-club context is only the fallback for rows the pipeline
  // didn't store one for. Without this, a 24-25 card described the 25-26 club —
  // and for a player who moved, that's a different club entirely.
  const tcSource = seasonTeamContext(player, sd);

  // The heat-style pitch (positionPitchSvg) collapses LCB/CB/RCB to a single CB
  // slot, so the classic picker's LCB/RCB choices are mapped onto CB here — the
  // first non-empty tier wins. Every other slot key matches 1:1.
  const qcPpColors = (() => {
    const src = manual.positionColors || {};
    const out = {};
    for (const slot of Object.keys(src)) {
      if (!src[slot]) continue;
      const ppSlot = (slot === 'LCB' || slot === 'RCB') ? 'CB' : slot;
      if (out[ppSlot] == null) out[ppSlot] = src[slot];
    }
    return out;
  })();

  // xG/xA season totals (seasonXgXa, shared with the Scouting Card). Pipeline totals only for the pipeline's own row (current club + season); any other
  // row — an earlier season, or the other club in a two-club season — per-90 x mins.
  const { xg: xgSeason, xa: xaSeason } = seasonXgXa(player, statsRow, sd);
  const fmt1 = (v) => (v == null ? '—' : v.toFixed(1));
  // Season tag on the stats line: the season of the row the figures come from, shown
  // whenever it isn't the CURRENT season (2026-27) — including when it's also the
  // player's own latest season (e.g. a player whose newest data is 2025-26 still
  // needs the "(25-26)" tag, since the card isn't showing 2026-27). Previously this
  // compared against the player's own latest row (allSummary[0].s) instead of the
  // real current season, so a player whose latest season WAS an old one silently
  // suppressed the tag. seasonBucketMatch (not ===) so a calendar-league literal
  // season ("2026") correctly counts as the same thing as the "2026-27" bucket.
  const statsSeasonTag = statsRow.s && !seasonBucketMatch(statsRow.s, CURRENT_SEASON)
    ? (/^\d{4}-\d{2}$/.test(statsRow.s) ? statsRow.s.slice(2) : statsRow.s) : '';
  // Same abbreviation, but always present (not just when it differs from the
  // latest season) — feeds the optional season/comparison/league context tag,
  // which replaces the auto "(xx-xx)" tag above rather than duplicating it.
  const statsSeasonFull = statsRow.s
    ? (/^\d{4}-\d{2}$/.test(statsRow.s) ? statsRow.s.slice(2) : statsRow.s) : '';

  const rawPosToken = (player.position || '').split(',')[0].trim();
  const posKey = TOKEN_TO_POS_KEY[rawPosToken] || player.roleKey || 'CF';
  // "25-26 | VS ATT | ENG3" — season of the stats row, the percentile comparison
  // group (same posKey the role bars/team-context panel already compare against),
  // and the stats row's own league (sdLeague, not hdrLeague — a team-identity
  // override shouldn't relabel which league these particular numbers came from).
  const seasonContextTag = [statsSeasonFull, `VS ${posKey}`, leagueShortCode(sdLeague)]
    .filter(Boolean).join(' | ');
  const headerAccent = (manual.headerColorOverride && OVERRIDE_HEADER_COLORS[manual.headerColorOverride])
    || POSITION_HEADER_COLORS[posKey]
    || null;
  const headerBgL = headerAccent ? darkenHex(headerAccent, 0.72) : HEADER_L;
  const headerBgR = headerAccent ? darkenHex(headerAccent, 0.85) : HEADER_R;
  const validRoles = APP_ROLES[posKey] || [];
  const rcs = player.roleCareerScores || {};
  const seasonRoles = sd.roles || {};
  const roleSource = Object.keys(seasonRoles).length > 0 ? seasonRoles : rcs;
  const sortedRoles = Object.entries(roleSource)
    .filter(([role]) => validRoles.length === 0 || validRoles.includes(role))
    .sort((a, b) => b[1] - a[1]);

  const strengths = sd.strengths || player.latestStrengths || [];
  const weaknesses = sd.weaknesses || player.latestWeaknesses || [];

  // Manual GBE values. The pipeline can't see everything that counts (loan spells
  // recorded oddly, continental minutes missing from the CSV), so each component is
  // individually overridable. Blank falls through to the derived value, and the
  // total recomputes from whatever the parts end up being unless it too is set.
  const _g = manual.gbeOv || {};
  const _num = (v, fb) => (v === '' || v == null || isNaN(Number(v)) ? fb : Number(v));
  const band = _num(_g.band, player.gbeBand || 6);
  const domPts    = _num(_g.domPts,    player.gbeDomPts    ?? 0);
  const contPts   = _num(_g.contPts,   player.gbeContPts   ?? 0);
  // League Quality points are a function of the band, so overriding the band must
  // move them. Only fall back to the pipeline's stored figure when the band is the
  // pipeline's own; otherwise derive from the band actually in use.
  const _bandOv = _g.band !== '' && _g.band != null;
  const lqPts     = _num(_g.lqPts,
    _bandOv ? [12,10,8,6,4,2][Math.max(0,Math.min(5,band-1))]
            : (player.gbeLqPts ?? [12,10,8,6,4,2][Math.max(0,Math.min(5,band-1))]));
  const finishPts = _num(_g.finishPts, player.gbeFinishPts ?? 0);
  const progPts   = _num(_g.progPts,   player.gbeProgPts   ?? 0);
  const _gbeDirty = ['band','domPts','contPts','lqPts','finishPts','progPts']
    .some(k => _g[k] !== '' && _g[k] != null);
  const gbeTotal  = _num(_g.total,
    _gbeDirty ? (domPts+contPts+lqPts+finishPts+progPts)
              : (player.gbeTotal ?? (domPts+contPts+lqPts+finishPts+progPts)));
  // Home nation players get an automatic pass regardless of points total —
  // mirrors PlayerCard.js's exact HOME_NATIONS check.
  const HOME_NATIONS = new Set(['england','scotland','wales','ireland','northern ireland','republic of ireland']);
  const birthLower = (player.birthCountry || '').toLowerCase();
  const passportLower = (player.passportCountries || '').toLowerCase();
  const isHomeNation = [...HOME_NATIONS].some(n => birthLower.includes(n) || passportLower.includes(n));
  // Badge is a straight PASS/FAIL. Anything short of a pass is a fail — the
  // exceptions-panel / ESC messaging is a separate note shown only when it
  // actually applies, not a third badge state.
  const gbePass    = isHomeNation || gbeTotal >= 15;
  const gbeStatus  = gbePass ? 'PASS' : 'FAIL';
  // Note shown under the bars for players who fail outright but still have a route in:
  //  - 10–14 pts: eligible for GBE Exceptions Panel review
  //  - <10 pts but flagged exceptional talent: ESC eligible
  // Players who pass, or who fail with no route in, get no extra note.
  const gbePanelEligible = !gbePass && gbeTotal >= 10;
  const escOverrideOn = !!manual.escOverride;
  const gbeEscEligible   = escOverrideOn || (!gbePass && gbeTotal < 10 && !!player.escEligible);
  // A manually chosen reason always wins; otherwise fall back to whatever the
  // automatic check derived.
  const escReasons = escOverrideOn
    ? (manual.escReason ? [manual.escReason] : computeEscReasons(player))
    : (gbeEscEligible ? computeEscReasons(player) : []);
  // FAIL badge is orange when the player is in the Exceptions Panel range —
  // a distinct "not dead, needs review" signal vs a hard red no-route fail.
  const gbeColor   = gbePass ? '#3da65b' : gbePanelEligible ? '#f0a637' : '#c7363c';

  // Team context — placeholder identity stats (team stats CSV not yet integrated)
  const teamPlayers = (players||[]).filter(p=>p.team===player.team&&p.careerScore!=null);
  const squadAvg = teamPlayers.length>0 ? (teamPlayers.reduce((s,p)=>s+p.careerScore,0)/teamPlayers.length) : null;

  const groupKeys = ['A', 'D', 'P'];
  const totalRows = groupKeys.reduce((s, k) => s + (groups[k] ? groups[k].length : 0), 0);
  const activeSections = groupKeys.filter(k => groups[k] && groups[k].length > 0).length;
  // Left column starts closer to the header than the right panels do, and always
  // extends to the card's bottom edge — the container itself is taller now, but
  // CHART_HEIGHT below is intentionally fixed (matches PlayerScoutingCard.js exactly)
  // so bar-to-bar spacing stays at the original rhythm instead of stretching to fill
  // the extra room; the extra space just becomes breathing margin instead.
  const LEFT_TOP = 296;
  const CHART_HEIGHT = 671;
  const FULL_OVERHEAD = 193;
  const SECTION_TITLE_H = 48;
  const FIXED_OVERHEAD = FULL_OVERHEAD - (3 - activeSections) * SECTION_TITLE_H;
  const MIN_ROW_H = 8, MAX_ROW_H = 55;
  let rowH = totalRows > 0
    ? Math.max(MIN_ROW_H, Math.min(MAX_ROW_H, Math.floor((CHART_HEIGHT - FIXED_OVERHEAD) / totalRows) - 1))
    : MAX_ROW_H;
  // The container is taller than the fixed 671px budget above (LEFT_TOP starts higher
  // than the original card did), which left dead space at the bottom. Spread that slack
  // across EVERY row plus the section/axis gaps (not just 3 big lumps at the section
  // boundaries) so the block stretches to the bottom without looking like clustered
  // groups separated by obviously oversized gaps.
  const leftoverSlack = Math.max(0, (1080 - LEFT_TOP) - CHART_HEIGHT);
  const totalSlots = totalRows + 4; // top-of-Attacking + before-Defensive + before-Possession + before-axis
  const PER_ROW_EXTRA = totalSlots > 0 ? leftoverSlack / totalSlots : 0;
  const EXTRA_GAP = Math.round(PER_ROW_EXTRA);

  const buildGroupBars = (grpKey) => {
    const rows = groups[grpKey] || [];
    return rows.map(([label, pct, val]) => {
      const displayLabel = METRIC_LABEL_MAP[label] || label;
      const isPercentMetric = /%/.test(displayLabel);
      // val sometimes arrives as a pre-formatted string from the pipeline (e.g. "42.35")
      // rather than a number — coerce first so the 1dp/2dp rule actually applies either way.
      const numVal = typeof val === 'number' ? val : parseFloat(val);
      const formattedVal = !isNaN(numVal) ? numVal.toFixed(isPercentMetric ? 1 : 2) : val;
      return barRow(displayLabel, pct, formattedVal, rowH, PER_ROW_EXTRA);
    }).join('');
  };

  const isGK = rawPosToken === 'GK' || (player.roleKey || '').startsWith('GK');

  const leagueDisplayName = sharedLeagueDisplayName(hdrLeague);

  const container = document.createElement('div');
  container.style.position = 'fixed';
  container.style.left = '-9999px';
  container.style.top = '0';
  container.style.width = '1920px';
  container.style.height = '1080px';

  const PANEL_BG = 'linear-gradient(180deg, rgba(255,255,255,0.07), rgba(255,255,255,0.025))';
  const PANEL_BORDER = 'rgba(255,255,255,0.13)';
  const PANEL_SHADOW = '0 8px 24px rgba(0,0,0,0.35), inset 0 1px 0 rgba(255,255,255,0.06)';
  const PANEL_RADIUS = 14;
  const PANEL_PAD = 22;
  const PANEL_GAP_H = 24;
  const PANEL_GAP_V = 24;

  const STYLE_PANEL_W = Math.floor((920 - PANEL_GAP_H) / 2); // 448
  const CAREER_PANEL_W = 920 - PANEL_GAP_H - STYLE_PANEL_W;  // 448
  // Career blend (default) vs This season — one toggle shared with the sidebar Style
  // filter and the Profile tab's Style Scores panel (see styleRolesFor in
  // constants.js for the sidebar's version). Here, "selected season" is whichever
  // season this card is already showing (sd/chosenSeasonKey above, from the card's
  // own Season picker or its most-recent-with-data default) — not a second,
  // independent season choice.
  const styleScoreMode = manual.styleScoreMode === 'season' ? 'season' : 'career';
  const qcRolesSeason = (sd.qcRoles && Object.keys(sd.qcRoles).length) ? sd.qcRoles : null;
  const qcRoles = styleScoreMode === 'season' ? qcRolesSeason : (player.qcRoleCareerScores || player.qcLatestRoles);
  const realRoles = qcRoles && Object.keys(qcRoles).length
    ? Object.entries(qcRoles).sort((a, b) => b[1] - a[1]).slice(0, 6)
    : PLACEHOLDER_ROLES;
  const rolesRankedHtml = rolesRankedSvgHtml(STYLE_PANEL_W - PANEL_PAD * 2, realRoles);
  const styleNote = styleScoreMode === 'season'
    ? (qcRolesSeason ? `Style: ${chosenSeasonKey}` : 'Style: — (no data this season)')
    : '';

  const STYLE_TOP = 322;
  const STYLE_HEADER_H = 40;
  const ROLES_ROW_H = 46;
  const rolesSvgHeight = PLACEHOLDER_ROLES.length * ROLES_ROW_H + 8;
  const careerChartHtml = careerTrajectorySvg(player, CAREER_PANEL_W - PANEL_PAD * 2, rolesSvgHeight, !!manual.showForecast, posKey, !!manual.useBestRoleCareer, true);

  const ROW1_PANEL_H = PANEL_PAD * 2 + STYLE_HEADER_H + rolesSvgHeight;
  const ROW2_TOP = STYLE_TOP + ROW1_PANEL_H + PANEL_GAP_V;

  const TEAM_CONTEXT_CONTENT_H = STYLE_HEADER_H + 5 * 52 + 16; // header + 5 metric rows + extra bottom breathing room
  const ROW2_PANEL_H = PANEL_PAD * 2 + TEAM_CONTEXT_CONTENT_H;

  // Physical bottom-tile — 3-way choice (item 7), always offered regardless
  // of halfTeamContext: 'off' (default, unchanged layout), 'half' (Team
  // Context forced to half width, physical graph in the secondary tile
  // Biography normally uses — Biography falls back into that same tile when
  // the player has no physical.json coverage, so the slot is never just
  // empty), 'replace' (physical graph takes Team Context's own full-width
  // panel outright; Team Context itself isn't drawn, and per spec Biography
  // doesn't apply in this mode — nothing competes for the secondary tile).
  const physicalTileMode = manual.physicalTileMode || 'off'; // 'off' | 'half' | 'replace'
  const hasPhysData = qcPhysRows.length > 0;
  // 'half' and 'replace' both force the ROW2 pair to split STYLE_PANEL_W /
  // CAREER_PANEL_W (box 1 holds Team Context or, in 'replace', Physical;
  // box 2 holds Physical in 'half' or Biography in 'replace') — only 'off'
  // still follows the standalone halfTeamContext checkbox.
  const splitRow2 = physicalTileMode === 'half' || physicalTileMode === 'replace';
  const teamContextPanelW = splitRow2 ? STYLE_PANEL_W : (manual.halfTeamContext ? STYLE_PANEL_W : 920);
  const teamContextBarW = teamContextPanelW - PANEL_PAD * 2;

  const attributeTagsHtml = (arr, bg, fg, border) => arr.slice(0,6).map(s =>
    `<span style="font-size:13px;background:${bg};color:${fg};border:1px solid ${border};border-radius:14px;padding:4px 11px;display:inline-block;margin:0 6px 6px 0;">${s}</span>`
  ).join('');

  // Box 2's shared position (984 + box1Width + gap) — box1Width varies with
  // mode, so this is computed fresh per call rather than hardcoded to
  // STYLE_PANEL_W, even though every current caller happens to pass that.
  const boxAt = (box1W, innerHtml) => `<div style="position:absolute;top:${ROW2_TOP}px;left:${984 + box1W + PANEL_GAP_H}px;width:${920 - box1W - PANEL_GAP_H}px;height:${ROW2_PANEL_H}px;background:${PANEL_BG};border:1px solid ${PANEL_BORDER};border-radius:${PANEL_RADIUS}px;padding:${PANEL_PAD}px;box-sizing:border-box;overflow:hidden;box-shadow:${PANEL_SHADOW};">${innerHtml}</div>`;
  const physicalTileHtml = (w, h) => `
    <div style="font-size:22px;font-weight:700;color:${ACCENT_PINK};margin-bottom:4px;">Physical</div>
    <!-- Archetype name has no fixed length (up to "Recovery Defender") — never
         truncated: its own full-width line, wraps instead of ellipsis. -->
    <div style="font-size:14px;font-weight:600;color:#9aa3b8;line-height:1.3;margin-bottom:8px;">
      ${qcGrade != null ? `<span style="font-weight:800;color:${gradeColor(qcGrade)};">Grade ${qcGrade}</span> · ` : ''}${qcArchetype || ''}${qcPoolLabel ? ` <span style="font-size:11px;color:#64748b;">(${qcPoolLabel})</span>` : ''}
    </div>
    <div style="position:relative;width:100%;height:${h - 48}px;">
      ${radarRowsSvg(w, h - 48, qcPhysRows, { wrapLabels: true, radius: Math.min(h, w) / 2 - 42, labelGap: 6, fontSize: 9.5, fontWeight: 600 })}
    </div>`;
  const biographyHtml = `
    <div style="font-size:22px;font-weight:700;color:${ACCENT_PINK};margin-bottom:14px;">Biography</div>
    ${manual.biography ? `<div style="font-size:20px;line-height:1.5;font-weight:600;color:#fff;white-space:pre-line;">${bioHtml(manual.biography)}</div>` : ''}
    ${manual.scoutStatus && SCOUT_STATUS_STYLES[manual.scoutStatus] ? `<div style="position:absolute;left:${PANEL_PAD}px;bottom:${PANEL_PAD}px;"><span style="display:inline-block;font-size:12px;font-weight:800;text-transform:uppercase;letter-spacing:.04em;padding:6px 14px;border-radius:6px;background:${SCOUT_STATUS_STYLES[manual.scoutStatus].bg};color:${SCOUT_STATUS_STYLES[manual.scoutStatus].fg};border:1px solid ${SCOUT_STATUS_STYLES[manual.scoutStatus].border};">${manual.scoutStatus}</span></div>` : ''}`;

  container.innerHTML = `
    <div id="qc-card-root" style="width:1920px;height:1080px;overflow:hidden;background:${BG};font-family:'Montserrat',sans-serif;color:#fff;position:relative;box-sizing:border-box;">

      <!-- HEADER GRADIENT BAND — FULL WIDTH -->
      <div style="position:absolute;top:0;left:0;width:1920px;height:292px;background:linear-gradient(to right, ${headerBgL} 0%, ${headerBgR} 100%);box-shadow:inset 0 1px 0 rgba(255,255,255,0.08);"></div>

      <!-- PHOTO -->
      <div style="position:absolute;left:-12px;top:16px;width:261px;height:261px;background-color:transparent;background-image:url('${photo}');background-size:cover;background-position:center top;border-radius:0 14px 14px 0;"></div>

      <!-- NAME / POSITION / FOOT / FLAG / AGE -->
      <div style="position:absolute;left:248px;top:24px;width:560px;font-size:53.2px;font-weight:700;line-height:1.05;letter-spacing:-0.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${manual.nameOverride || player.name}</div>
      <div style="position:absolute;left:248px;top:90px;display:flex;align-items:center;">
        <span style="font-size:26.6px;font-weight:600;color:#fff;white-space:nowrap;">${manual.posLabelOverride || POSITION_LABELS[rawPosToken] || rawPosToken}</span>
        ${(cardFoot && cardFoot !== 'unknown' && cardFoot !== 'nan') ? `<span style="font-size:21.3px;color:#c0c0c0;white-space:nowrap;margin-left:14px;">${formatFoot(cardFoot)}</span>` : ''}
      </div>
      <div style="position:absolute;left:248px;top:148px;display:flex;align-items:center;gap:10px;">
        ${countryToIso2(player.birthCountry) ? `<div style="width:36px;height:22px;flex-shrink:0;background-size:cover;background-position:center;background-image:url('https://flagcdn.com/w80/${countryToIso2(player.birthCountry)}.png');border-radius:2px;box-shadow:inset 0 0 0 1px rgba(255,255,255,0.15);"></div>` : ''}
        <span style="font-size:26.6px;font-weight:600;color:#fff;white-space:nowrap;">${player.age} years old</span>
        ${(manual.showScorePills !== false && player.careerScore != null) ? `<span style="display:inline-flex;align-items:center;justify-content:center;line-height:1;margin-left:8px;min-width:18px;font-size:19px;font-weight:800;padding:7px 13px;border-radius:7px;background:${pillColor(player.careerScore).bg};color:#07090f;">${Math.round(player.careerScore)}</span>` : ''}
        ${(manual.showScorePills !== false && player.potentialScore != null) ? `<span style="display:inline-flex;align-items:center;justify-content:center;line-height:1;min-width:18px;font-size:19px;font-weight:800;padding:7px 13px;border-radius:7px;background:${pillColor(player.potentialScore).bg};color:#07090f;">${Math.round(player.potentialScore)}</span>` : ''}
      </div>

      <!-- APPS / GOALS / xG / ASSISTS / xA / MINS row (replaces nav links) -->
      <!-- nowrap + no shrinking: if the row is ever measured narrower than its content
           (html-to-image copies the live width), the season tag used to break at its
           hyphen onto a second line. Now the row just runs on; there's ~900px spare. -->
      <div style="position:absolute;left:248px;top:227px;display:flex;align-items:baseline;gap:32px;white-space:nowrap;">
        ${[
          ['Apps', statsRow.m != null ? String(statsRow.m) : '—'],
          ['Goals', statsRow.g != null ? String(statsRow.g) : '—'],
          ...(isGK ? [] : [['xG', fmt1(xgSeason)]]),
          ['Assists', statsRow.a != null ? String(statsRow.a) : '—'],
          ...(isGK ? [] : [['xA', fmt1(xaSeason)]]),
          ['Mins', statsRow.mins ? statsRow.mins.toLocaleString() : '—'],
        ].map(([lab,val]) => `
          <div style="display:flex;align-items:baseline;gap:6px;flex-shrink:0;">
            <span style="font-size:27.9px;font-weight:700;color:#fff;">${val}</span>
            <span style="font-size:16px;font-weight:500;color:#9aa3b8;text-transform:uppercase;letter-spacing:.04em;">${lab}</span>
          </div>`).join('')}
        ${manual.showSeasonContext
          ? (seasonContextTag ? `<span style="font-size:16px;font-weight:500;color:#9aa3b8;text-transform:uppercase;letter-spacing:.04em;flex-shrink:0;">${seasonContextTag}</span>` : '')
          : (statsSeasonTag ? `<span style="font-size:20px;font-weight:500;color:#9aa3b8;margin-left:-14px;flex-shrink:0;">(${statsSeasonTag})</span>` : '')}
      </div>

  <!-- CREST / TEAM / LEAGUE -->
      ${hdrCrest ? `<div style="position:absolute;left:${hdrTeam.length >= 12 ? 720 : 740}px;top:22px;width:155px;height:210px;background-size:contain;background-repeat:no-repeat;background-position:center;background-image:url('${hdrCrest}');filter:drop-shadow(0 1px 2px rgba(0,0,0,0.3));${badgeNudge}"></div>` : ''}
      <div style="position:absolute;left:${teamTextLeft}px;top:90px;width:275px;font-size:32px;font-weight:800;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;${(manual.teamOverride || hdrTeam).length >= 16 ? 'letter-spacing:-1px;' : ''}${hdrTextNudge}">${manual.teamOverride || hdrTeam}</div>
      <div style="position:absolute;left:${teamTextLeft}px;top:150px;display:flex;align-items:center;${hdrTextNudge}">
        <span style="font-size:21px;font-weight:500;color:#fff;white-space:nowrap;">${leagueDisplayName}</span>
        ${countryToIso2(leagueToCountry(hdrLeague)) ? `<div style="width:32px;height:20px;flex-shrink:0;margin-left:${manual.shiftTeamText ? 30 : 27}px;background-size:cover;background-position:center;background-image:url('https://flagcdn.com/w80/${countryToIso2(leagueToCountry(hdrLeague))}.png');border-radius:2px;box-shadow:inset 0 0 0 1px rgba(255,255,255,0.15);"></div>` : ''}
      </div>
      ${player.onLoan ? `<div style="position:absolute;left:${teamTextLeft}px;top:194px;font-size:21.3px;color:#d9d9d9;white-space:nowrap;${hdrTextNudge}">On Loan</div>` : ''}


      <div style="position:absolute;left:1188px;top:36px;width:2px;height:210px;background:rgba(255,255,255,0.14);"></div>

      <!-- INFO BOX -->
      ${[['Height:', manual.heightOverride || cmToFeet(player.height) || '—'], ['xValue:', manual.valueOverride || (player.xValue != null ? formatMV(player.xValue) : '—')], ['Contract:', manual.contractOverride || ((player.contractYear && player.contractYear !== 'nan') ? String(player.contractYear) : '—')], ['Agent:', manual.agentOverride || '—']].map(([k,v],i) => `
        <div style="position:absolute;left:1208px;top:${50 + i*48}px;font-size:18px;font-weight:500;color:#9aa3b8;white-space:nowrap;">${k}</div>
        <div style="position:absolute;left:1353px;top:${50 + i*48}px;font-size:18px;font-weight:600;color:#fff;white-space:nowrap;">${truncateText(v, 20)}</div>`).join('')}

      ${manual.showPitchPosition ? (manual.pitchStyle === 'heat' ? `
      <!-- PITCH POSITION — Player Pager heat-style pitch (replaces GBE). Same
           renderer the pager uses (positionPitchSvg), so a player reads
           identically on both cards; supports the same optional heatmap layer. -->
      <div style="position:absolute;top:24px;left:1510px;width:390px;height:260px;display:flex;align-items:center;justify-content:center;">
        ${positionPitchSvg(player, 390, 254, qcPpColors, null, manual.heatmapDataUrl || '', manual.heatOpacity != null ? manual.heatOpacity : 0.3, null)}
      </div>` : `
      <!-- PITCH POSITION (replaces GBE) -->
      <div style="position:absolute;top:24px;left:1510px;width:390px;height:260px;display:flex;align-items:center;justify-content:center;">
        <div style="width:100%;max-width:390px;">${pitchDiagramSvg(player, manual.positionColors)}</div>
      </div>`) : `
      <!-- GBE -->
      <div style="position:absolute;top:24px;left:1510px;width:390px;background:rgba(255,255,255,0.05);border:1px solid rgba(255,255,255,0.10);border-radius:12px;padding:20px 24px;">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:18px;">
          <span style="font-size:15px;font-weight:700;color:#9aa3b8;text-transform:uppercase;letter-spacing:.04em;white-space:nowrap;">GBE Calculation</span>
          <div style="display:flex;align-items:center;gap:10px;flex-shrink:0;">
            <span style="font-size:19px;font-weight:800;color:#fff;white-space:nowrap;">${gbeTotal} pts</span>
            <span style="font-size:16px;font-weight:800;color:${gbeColor};background:${gbeColor}22;border:1px solid ${gbeColor};border-radius:6px;padding:5px 14px;white-space:nowrap;">${gbeStatus}</span>
          </div>
        </div>
        <div style="display:flex;flex-direction:column;gap:11px;">
          ${gbeThresholdBar('Domestic Apps', domPts, 12)}
          ${gbeThresholdBar('Continental', contPts, 8)}
          ${gbeThresholdBar('League Band', lqPts, 12)}
          ${gbeThresholdBar('Finish/Prog', finishPts + progPts, 10)}
        </div>
        ${isHomeNation ? `<div style="margin-top:14px;font-size:12px;font-weight:600;color:#3da65b;border-top:1px solid rgba(61,166,91,0.2);padding-top:10px;">✓ Auto Pass — Home Nation</div>` : ''}
        ${gbePanelEligible ? `<div style="margin-top:14px;font-size:12px;font-weight:600;color:#f0c56a;border-top:1px solid rgba(240,197,106,0.2);padding-top:10px;">Eligible for GBE Exceptions Panel review</div>` : ''}
        ${gbeEscEligible ? `<div style="margin-top:14px;font-size:12px;font-weight:600;color:#f97316;border-top:1px solid rgba(249,115,22,0.2);padding-top:10px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">⚡ ESC Eligible${escReasons.length ? ` — ${escReasons[0]}` : ' — may qualify via exceptional talent panel'}</div>` : ''}
      </div>`}

      <!-- ============ LEFT COLUMN: bars from bottom of header to bottom of card ============ -->

      <div style="position:absolute;top:${LEFT_TOP}px;left:0px;width:920px;height:${1080-LEFT_TOP}px;overflow:hidden;box-sizing:border-box;padding-left:24px;padding-top:12px;">
        ${groups.A && groups.A.length ? `<div style="font-size:24px;font-weight:800;color:#f3f5f7;margin:${EXTRA_GAP}px 0 6px;">${isGK ? 'Goalkeeping' : 'Attacking'}</div>${buildGroupBars('A')}` : ''}
        ${groups.D && groups.D.length ? `<div style="font-size:24px;font-weight:800;color:#f3f5f7;margin:${8+EXTRA_GAP}px 0 6px;">Defensive</div>${buildGroupBars('D')}` : ''}
        ${groups.P && groups.P.length ? `<div style="font-size:24px;font-weight:800;color:#f3f5f7;margin:${8+EXTRA_GAP}px 0 6px;">Possession</div>${buildGroupBars('P')}` : ''}
        ${!(groups.A && groups.A.length) && !(groups.D && groups.D.length) && !(groups.P && groups.P.length) ? `<div data-no-metrics="1" style="margin-top:160px;text-align:center;font-size:24px;font-weight:600;color:#9aa3b8;">No percentile data for this season<div style="font-size:17px;font-weight:500;color:#5e6678;margin-top:8px;">${Object.keys(sd).length ? 'too few league minutes for percentiles' : 'cup / international minutes only'}</div></div>` : ''}
        <div style="display:flex;align-items:center;margin-top:${6+EXTRA_GAP}px;">
          <div style="width:188px;flex-shrink:0;"></div>
          <div style="flex:1;position:relative;height:26px;">
            ${[0,10,20,30,40,50,60,70,80,90,100].map(p=>`<span style="position:absolute;left:${p}%;top:0;transform:translateX(${p===0?'0':p===100?'-100%':'-50%'});font-size:12px;font-weight:600;color:#c4cbd9;">${p}%</span>`).join('')}
            <span style="position:absolute;left:50%;top:14px;transform:translateX(-50%);font-size:9px;font-weight:600;color:#5e6678;text-transform:uppercase;letter-spacing:.05em;">Avg</span>
          </div>
        </div>
        <div style="display:flex;">
          <div style="width:188px;flex-shrink:0;"></div>
          <div style="flex:1;text-align:center;font-size:14px;font-weight:700;color:${LABEL_COL};padding-top:6px;">Percentile Rank</div>
        </div>
      </div>

      <!-- vertical divider between bars and right column -->
      <div style="position:absolute;left:944px;top:${LEFT_TOP}px;width:2px;height:${1080-LEFT_TOP}px;background:rgba(255,255,255,0.14);"></div>

      <!-- ============ RIGHT COLUMN: STYLE + CAREER panels (row 1), TEAM CONTEXT + BIOGRAPHY panels (row 2) ============ -->

      <!-- STYLE panel -->
      <div style="position:absolute;top:${STYLE_TOP}px;left:984px;width:${STYLE_PANEL_W}px;height:${ROW1_PANEL_H}px;background:${PANEL_BG};border:1px solid ${PANEL_BORDER};border-radius:${PANEL_RADIUS}px;padding:${PANEL_PAD}px;box-sizing:border-box;overflow:hidden;box-shadow:${PANEL_SHADOW};">
        <div style="display:flex;align-items:baseline;gap:8px;margin-bottom:14px;">
          <div style="font-size:22px;font-weight:700;color:${ACCENT_PINK};">Style</div>
          ${styleNote ? `<div style="font-size:13px;font-weight:600;color:#9aa3b8;">${styleNote}</div>` : ''}
        </div>
        ${rolesRankedHtml}
      </div>

      <!-- CAREER panel (trajectory line chart from player.sh) -->
      <div style="position:absolute;top:${STYLE_TOP}px;left:${984 + STYLE_PANEL_W + PANEL_GAP_H}px;width:${CAREER_PANEL_W}px;height:${ROW1_PANEL_H}px;background:${PANEL_BG};border:1px solid ${PANEL_BORDER};border-radius:${PANEL_RADIUS}px;padding:${PANEL_PAD}px;box-sizing:border-box;overflow:hidden;box-shadow:${PANEL_SHADOW};">
        <div style="font-size:22px;font-weight:700;color:${ACCENT_PINK};margin-bottom:14px;">Career</div>
        ${careerChartHtml}
      </div>

      <!-- TEAM CONTEXT / PHYSICAL panel — box 1 of the ROW2 pair. Half width
           (aligned with Style) in 'half'/'replace' (both force the split,
           regardless of the standalone halfTeamContext checkbox, which only
           governs 'off'), full width in 'off' unless that checkbox is on.
           'replace' swaps this box's CONTENT to the physical graph outright
           (same box, same width — "takes the whole Team Context tile" means
           100% of this one box, not that the box itself grows) rather than
           drawing Team Context at all. -->
      <div style="position:absolute;top:${ROW2_TOP}px;left:984px;width:${teamContextPanelW}px;height:${ROW2_PANEL_H}px;background:${PANEL_BG};border:1px solid ${PANEL_BORDER};border-radius:${PANEL_RADIUS}px;padding:${PANEL_PAD}px;box-sizing:border-box;overflow:hidden;box-shadow:${PANEL_SHADOW};">
        ${physicalTileMode === 'replace'
          ? (hasPhysData ? physicalTileHtml(teamContextPanelW - PANEL_PAD * 2, ROW2_PANEL_H - PANEL_PAD * 2) : '<div style="font-size:16px;color:#5e6678;">No physical.json coverage for this player/season.</div>')
          : `<div style="font-size:22px;font-weight:700;color:${ACCENT_PINK};margin-bottom:14px;">Team Context</div>${teamRangeBarHtml({ ...player, teamContext: tcSource }, posKey, teamContextBarW)}`}
      </div>

      <!-- Box 2 of the ROW2 pair, same position in both modes that use it —
           content is mode-fixed, never competing: 'half' always shows
           Physical here (never Biography, per spec); 'replace' always shows
           Biography here (never Physical — box 1 already has it); 'off'
           keeps the original standalone-checkbox behaviour. -->
      ${(() => {
        if (physicalTileMode === 'half') {
          if (!hasPhysData) return '';
          return boxAt(STYLE_PANEL_W, physicalTileHtml(CAREER_PANEL_W - PANEL_PAD * 2, ROW2_PANEL_H - PANEL_PAD * 2));
        }
        if (physicalTileMode === 'replace') {
          if (!manual.biography && !manual.scoutStatus) return '';
          return boxAt(STYLE_PANEL_W, biographyHtml);
        }
        // 'off'
        if (!manual.halfTeamContext || (!manual.biography && !manual.scoutStatus)) return '';
        return boxAt(STYLE_PANEL_W, biographyHtml);
      })()}

    </div>
  `;

  document.body.appendChild(container);
  return container;
}

const qcInputStyle = {
  width: '100%', background: '#0d1424', border: '1px solid #1e2d4a', borderRadius: 5,
  color: '#fff', padding: '7px 9px', fontSize: 11.5, outline: 'none', fontFamily: 'inherit', boxSizing: 'border-box',
};
const qcLabelStyle = { fontSize: 10, color: '#9ca3af', textTransform: 'uppercase', letterSpacing: '.06em', marginBottom: 4, display: 'block', textAlign: 'left' };

export default function QuickCardModal({ player, players, onClose, styleScoreMode = 'career', physicalData = null }) {
  const isMobile = useIsMobile();
  const [downloading, setDownloading] = useState(false);
  const [agentOverride, setAgentOverride] = useState('');
  const [nameOverride, setNameOverride] = useState('');
  const [valueOverride, setValueOverride] = useState('');
  const [heightOverride, setHeightOverride] = useState('');
  const [footOverride, setFootOverride] = useState(''); // '' = from data; 'left' | 'right' | 'both'
  const [showSeasonContext, setShowSeasonContext] = useState(false); // off by default
  const [teamOverride, setTeamOverride] = useState('');
  // Search-picked display club — { team, league, fotmobId } — swaps club name,
  // badge, league name and league flag on the card while stats stay from the
  // selected season. fotmobId is taken from the picked club's own players so
  // the badge resolves without depending on the static map.
  const [teamPick, setTeamPick] = useState(null);
  const [teamPickQuery, setTeamPickQuery] = useState('');
  const [posLabelOverride, setPosLabelOverride] = useState('');
  const [uploadedPhotoDataUrl, setUploadedPhotoDataUrl] = useState('');
  const [biography, setBiography] = useState('');
  const [contractOverride, setContractOverride] = useState('');
  const [halfTeamContext, setHalfTeamContext] = useState(false);
  // 3-way choice (item 7) — always offered, not hidden under halfTeamContext
  // (the old 2-checkbox version only showed "show physical" once Team
  // Context was already halved by hand): 'off' (default), 'half' (Team
  // Context forced to half width, physical graph alongside — Biography
  // falls back into that slot when the player has no physical.json
  // coverage), 'replace' (physical graph takes Team Context's own panel
  // outright; Biography doesn't apply in this mode, per spec).
  const [physicalTileMode, setPhysicalTileMode] = useState('off');
  const [physAllOutfield, setPhysAllOutfield] = useState(false); // item 2: Same position (default) vs All outfield
  // Physical tile season — '' = auto (newest season with any physical.json
  // data for this player, resolved in buildQuickCardElement); otherwise one
  // of availablePhysSeasons below.
  const [physSeason, setPhysSeason] = useState('');
  const [showForecast, setShowForecast] = useState(false);
  const [useBestRoleCareer, setUseBestRoleCareer] = useState(false);
  // Was a checkbox that jumped the club block 20px right for wide badges. Same
  // control, now to the pixel and in both directions, with a badge offset beside it.
  const [headerTextNudge, setHeaderTextNudge] = useState(0);
  const [badgeNudge, setBadgeNudge] = useState(0);
  const [scoutStatus, setScoutStatus] = useState('');
  const [showScorePills, setShowScorePills] = useState(true);
  const [headerColorOverride, setHeaderColorOverride] = useState('');
  const [showPitchPosition, setShowPitchPosition] = useState(false);
  const [pitchStyle, setPitchStyle] = useState('classic'); // 'classic' dots | 'heat' Player Pager pitch
  const [heatRaw, setHeatRaw] = useState('');
  const [heatmapDataUrl, setHeatmapDataUrl] = useState('');
  const [heatExtract, setHeatExtract] = useState(true);
  const [heatOpacity, setHeatOpacity] = useState(30);
  const [escOverride, setEscOverride] = useState(false);
  const [positionColors, setPositionColors] = useState({});
  const [gbeOv, setGbeOv] = useState({});
  const [showGbeEdit, setShowGbeEdit] = useState(false);
  const [escReason, setEscReason] = useState('');
  const [seasonOverride, setSeasonOverride] = useState('');
  const BIO_MAX_LENGTH = scoutStatus ? 223 : 315;

  // Distinct season+club rows this player has data for, newest first, for the
  // season-override dropdown. Deduped by season+league (matching PlayerCard's tab
  // pattern) so a player with two entries in one season (e.g. a January transfer,
  // 25-26 at both club A and club B) shows as two separate, labeled options —
  // not one generic "25-26" that silently resolves to whichever club comes first.
  // Domestic league (standard/hidden/youth) rows sort before continental/
  // international rows within the same season, so e.g. "Czech 1." lists above
  // "Europa League Qualifiers" instead of whichever came first in the source data.
  const _rowTypeRank = (row) => ({ continental: 1, international: 2 }[row && row.type] ?? 0);
  const availableSeasons = (() => {
    const seen = new Set();
    return (player.allSeasonsSummary || [])
      .filter(row => row && row.s)
      .filter(row => { const k = `${row.s}||${row.l}`; if (seen.has(k)) return false; seen.add(k); return true; })
      .sort((a, b) => (SEASON_ORDER.indexOf(b.s) - SEASON_ORDER.indexOf(a.s)) || (_rowTypeRank(a) - _rowTypeRank(b)))
      .map(row => ({
        key: `${row.s}||${row.l || ''}`,
        label: row.team ? `${row.s} — ${row.team}${row.l ? ` (${row.l})` : ''}` : row.s,
      }));
  })();

  // Every season this player has a physical.json row for, newest first —
  // feeds the Physical tile's season selector (item 4). Empty when there's
  // no physicalData at all or none for this player; the selector itself
  // only renders once this has more than one option.
  const availablePhysSeasons = useMemo(() => {
    if (!physicalData) return [];
    return [...SEASON_ORDER].reverse().filter(s => physicalFor(physicalData, player.id, s));
  }, [physicalData, player.id]);

  // Diacritic-folded search over every distinct club in the loaded pool, so
  // "plzen" finds "Viktoria Plzeň". On mobile the pool is one position chunk;
  // a club with no players in that chunk won't appear — search on desktop or
  // pick a player from that club's group first.
  const teamPickChoices = useMemo(() => {
    const fold = (s) => String(s || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const q = fold(teamPickQuery.trim());
    if (q.length < 2) return [];
    const seen = new Set();
    const out = [];
    for (const p of (players || [])) {
      if (!p || !p.team || seen.has(p.team)) continue;
      if (!fold(p.team).includes(q)) continue;
      seen.add(p.team);
      out.push({ team: p.team, league: p.league || '', fotmobId: p.teamFotmobId || '' });
      if (out.length >= 10) break;
    }
    return out;
  }, [players, teamPickQuery]);

  const handleDownload = async () => {
    setDownloading(true);
    let el = null;
    try {
      await withExportTimeout((async () => {
        // Montserrat must actually be loaded in the browser BEFORE the live card is
        // built and cloned for export — html-to-image's clone step bakes each
        // element's getComputedStyle().cssText (including its computed width) onto
        // the clone. If Montserrat hasn't loaded yet, the live position/foot spans
        // get measured in the fallback font, baking a width that doesn't match how
        // wide the text actually paints once fontEmbedCSS renders it in Montserrat
        // — producing a foot-label gap that drifts by a different amount per
        // position label (longer/shorter labels have different fallback-vs-
        // Montserrat width deltas). This file defined ensureMontserratEmbedded()
        // but never called it, unlike every other card's download handler
        // (PlayerScoutingCard.js, CoachCard.js, ScatterChart.js's PNG export) —
        // that's the actual root cause the earlier live-DOM-only investigation
        // missed.
        await ensureMontserratEmbedded();
        const { toPng } = await import('html-to-image');
        // Never a blank photo: check the real photo loads (the same fetch html-to-image
        // will make); if it doesn't, use the app's silhouette. Capped at 4s — on a slow
        // or dropped mobile connection this used to hang forever with no fallback.
        let resolvedPhotoUrl = '';
        if (!uploadedPhotoDataUrl) {
          const real = photoUrl(player.name, player.team);
          const ok = await Promise.race([
            fetch(real).then(r => r.ok).catch(() => false),
            new Promise(r => setTimeout(() => r(false), 4000)),
          ]);
          resolvedPhotoUrl = ok ? real : PHOTO_FALLBACK;
        }
        el = buildQuickCardElement(player, players, { resolvedPhotoUrl, footOverride, agentOverride, nameOverride, valueOverride, heightOverride, contractOverride, teamOverride, teamPick, posLabelOverride, uploadedPhotoDataUrl, biography, halfTeamContext, showForecast, scoutStatus, showScorePills, headerColorOverride, showPitchPosition, pitchStyle, heatmapDataUrl, heatOpacity: Number(heatOpacity) / 100, useBestRoleCareer, seasonOverride, headerTextNudge, badgeNudge, escOverride, escReason, positionColors, gbeOv, styleScoreMode, showSeasonContext, physicalTileMode, physAllOutfield, physSeason }, physicalData);
        const cardNode = el.querySelector('#qc-card-root') || el;
        // Every remote image (photo/crest/flags) resolved or swapped for a local
        // fallback BEFORE toPng runs, so its own embedding fetch can never stall —
        // this, not pixelRatio, was always 1 (1920x1080 output, well under any
        // iOS canvas limit regardless of device).
        await preloadCardImages(cardNode, { timeoutMs: isMobile ? 8000 : 15000 });
        const opts = {
          width: 1920, height: 1080, pixelRatio: 1, backgroundColor: BG,
          cacheBust: true, fontEmbedCSS: MONTSERRAT_EMBED_CSS,
          imagePlaceholder: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
        };
        // Was called twice in a row (the first result discarded) — pure wasted
        // render time, worst on exactly the slow mobile connections most likely
        // to stall mid-render.
        const dataUrl = await toPng(cardNode, opts);
        // The share sheet (inside deliverPng) needs a FRESH tap to fire — not this
        // async render, which has long since spent the gesture that started it.
        // deliverPng already does this: it shows a Save button once the PNG is
        // ready, and only calls navigator.share from that tap.
        await deliverPng(dataUrl, `${player.name.replace(/\s+/g,'_')}_quick_card.png`);
      })(), 20000);
    } catch(e) {
      console.error(e);
      showExportError(e && e.message === 'timeout'
        ? "This is taking too long — check your connection and try again."
        : "Couldn't generate the card. Check your connection and try again.");
    } finally {
      if (el) document.body.removeChild(el);
      setDownloading(false);
    }
  };

  const handlePhotoUpload = (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => setUploadedPhotoDataUrl(ev.target.result);
    reader.readAsDataURL(file);
  };

  return (
    <div style={{position:'fixed',inset:0,background:'rgba(0,0,0,.85)',zIndex:9999,display:'flex',alignItems:isMobile?'flex-start':'center',justifyContent:'center',padding:isMobile?6:0}}
      onClick={e=>{if(e.target===e.currentTarget)onClose();}}>
      <div style={{background:'#09111e',border:'1px solid #1e2d45',borderRadius:12,padding:isMobile?16:32,textAlign:'center',boxShadow:'0 8px 40px rgba(0,0,0,.7)',boxSizing:isMobile?'border-box':undefined,width:isMobile?'100%':undefined,minWidth:isMobile?0:320,maxWidth:isMobile?'100%':360,maxHeight:isMobile?'97vh':'90vh',overflowY:'auto',WebkitOverflowScrolling:'touch'}}>
        <div style={{fontSize:15,fontWeight:700,color:'#e2e8f4',marginBottom:8}}>⚡ Quick Card</div>
        <div style={{fontSize:12,color:'#64748b',marginBottom:20}}>{player.name} · {player.team}</div>

        <div style={{marginBottom:12}}>
          <label style={qcLabelStyle}>Player Name</label>
          <input style={qcInputStyle} value={nameOverride} onChange={e=>setNameOverride(e.target.value)} placeholder={player.name} />
        </div>

        {availableSeasons.length > 1 && (
          <div style={{marginBottom:12}}>
            <label style={qcLabelStyle}>Season</label>
            <select style={qcInputStyle} value={seasonOverride} onChange={e=>setSeasonOverride(e.target.value)}>
              <option value="">Default (most recent)</option>
              {availableSeasons.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
            </select>
          </div>
        )}

        <div style={{marginBottom:12}}>
          <label style={qcLabelStyle}>xValue</label>
          <input style={qcInputStyle} value={valueOverride} onChange={e=>setValueOverride(e.target.value)} placeholder={player.xValue != null ? formatMV(player.xValue) : '—'} />
        </div>

        <div style={{marginBottom:12}}>
          <label style={qcLabelStyle}>Agent</label>
          <input style={qcInputStyle} value={agentOverride} onChange={e=>setAgentOverride(e.target.value)} placeholder="—" />
        </div>

        <div style={{marginBottom:12}}>
          <label style={qcLabelStyle}>Height</label>
          <input style={qcInputStyle} value={heightOverride} onChange={e=>setHeightOverride(e.target.value)} placeholder={cmToFeet(player.height) || '—'} />
        </div>

        <div style={{marginBottom:12}}>
          <label style={qcLabelStyle}>Foot</label>
          <select aria-label="Foot" style={qcInputStyle} value={footOverride} onChange={e=>setFootOverride(e.target.value)}>
            <option value="">Default ({formatFoot(player.foot)})</option>
            <option value="left">Left</option>
            <option value="right">Right</option>
            <option value="both">Both</option>
          </select>
        </div>

        <div style={{marginBottom:12}}>
          <label style={qcLabelStyle}>Contract</label>
          <input aria-label="Contract" style={qcInputStyle} value={contractOverride} onChange={e=>setContractOverride(e.target.value)} placeholder={(player.contractYear && player.contractYear !== 'nan') ? String(player.contractYear) : '—'} />
        </div>

        <div style={{display:'flex',alignItems:'center',gap:8,marginBottom:12,textAlign:'left'}}>
          <input type="checkbox" id="qc-half-tc" checked={halfTeamContext} onChange={e=>setHalfTeamContext(e.target.checked)} style={{cursor:'pointer'}} />
          <label htmlFor="qc-half-tc" style={{fontSize:11.5,color:'#cbd5e1',cursor:'pointer'}}>Team Context half-width (aligned with Style)</label>
        </div>

        <div style={{marginBottom:12,textAlign:'left'}}>
          <label style={qcLabelStyle}>Physical graph (outfield only)</label>
          <div style={{display:'flex',gap:4}}>
            {[['off','Off'],['half','Half'],['replace','Replace Team Context']].map(([k,lbl])=>(
              <button key={k} type="button" onClick={()=>setPhysicalTileMode(k)} style={{flex:1,padding:'5px 4px',borderRadius:5,border:`1px solid ${physicalTileMode===k?'#3b7de8':'#1e2d4a'}`,background:physicalTileMode===k?'#13284a':'transparent',color:physicalTileMode===k?'#93c5fd':'#9ca3af',fontSize:10.5,fontWeight:600,cursor:'pointer'}}>{lbl}</button>
            ))}
          </div>
          {physicalTileMode!=='off'&&(
            <div style={{display:'flex',gap:4,marginTop:5}}>
              {[[false,'Same position'],[true,'All outfield']].map(([v,lbl])=>(
                <button key={String(v)} type="button" onClick={()=>setPhysAllOutfield(v)} style={{flex:1,padding:'4px 4px',borderRadius:5,border:`1px solid ${physAllOutfield===v?'#3b7de8':'#1e2d4a'}`,background:physAllOutfield===v?'#13284a':'transparent',color:physAllOutfield===v?'#93c5fd':'#9ca3af',fontSize:10,fontWeight:600,cursor:'pointer'}}>{lbl}</button>
              ))}
            </div>
          )}
          {physicalTileMode!=='off'&&availablePhysSeasons.length>1&&(
            <div style={{marginTop:7}}>
              <select style={{...qcInputStyle,fontSize:10.5}} value={physSeason} onChange={e=>setPhysSeason(e.target.value)}>
                <option value="">Season: Default (most recent: {availablePhysSeasons[0]})</option>
                {availablePhysSeasons.map(s=><option key={s} value={s}>Season: {s}</option>)}
              </select>
            </div>
          )}
        </div>

        <div style={{display:'flex',alignItems:'center',gap:8,marginBottom:12,textAlign:'left'}}>
          <input type="checkbox" id="qc-season-context" checked={showSeasonContext} onChange={e=>setShowSeasonContext(e.target.checked)} style={{cursor:'pointer'}} />
          <label htmlFor="qc-season-context" style={{fontSize:11.5,color:'#cbd5e1',cursor:'pointer'}}>Show season / comparison / league (replaces the auto season tag)</label>
        </div>

        <div style={{display:'flex',alignItems:'center',gap:8,marginBottom:12,textAlign:'left'}}>
          <input type="checkbox" id="qc-forecast" checked={showForecast} onChange={e=>setShowForecast(e.target.checked)} style={{cursor:'pointer'}} />
          <label htmlFor="qc-forecast" style={{fontSize:11.5,color:'#cbd5e1',cursor:'pointer'}}>Show Career forecast (dashed line to potential)</label>
        </div>

        <div style={{display:'flex',alignItems:'center',gap:8,marginBottom:12,textAlign:'left'}}>
          <input type="checkbox" id="qc-best-role" checked={useBestRoleCareer} onChange={e=>setUseBestRoleCareer(e.target.checked)} style={{cursor:'pointer'}} />
          <label htmlFor="qc-best-role" style={{fontSize:11.5,color:'#cbd5e1',cursor:'pointer'}}>Career: best role score (scoutcard logic) instead of career score</label>
        </div>

        <div style={{marginBottom:12,textAlign:'left'}}>
          <label style={qcLabelStyle}>Header nudges (px, header only — for wide or unusually shaped badges)</label>
          <div style={{display:'flex',gap:8}}>
            <div style={{flex:1}}>
              <span style={{fontSize:9,color:'#64748b',display:'block',marginBottom:3}}>Badge</span>
              <input style={qcInputStyle} type="number" min={-20} max={20} value={badgeNudge}
                     onChange={e=>setBadgeNudge(e.target.value===''?0:Number(e.target.value))} />
            </div>
            <div style={{flex:1}}>
              <span style={{fontSize:9,color:'#64748b',display:'block',marginBottom:3}}>Header text</span>
              <input style={qcInputStyle} type="number" min={-20} max={20} value={headerTextNudge}
                     onChange={e=>setHeaderTextNudge(e.target.value===''?0:Number(e.target.value))} />
            </div>
          </div>
          <div style={{fontSize:9,color:'#475569',marginTop:4}}>
            Replaces the old "shift team text right" tick — that was a fixed +20, so type 20 for the same result.
          </div>
        </div>

        <div style={{display:'flex',alignItems:'center',gap:8,marginBottom:12,textAlign:'left'}}>
          <input type="checkbox" id="qc-score-pills" checked={showScorePills} onChange={e=>setShowScorePills(e.target.checked)} style={{cursor:'pointer'}} />
          <label htmlFor="qc-score-pills" style={{fontSize:11.5,color:'#cbd5e1',cursor:'pointer'}}>Show current/potential score pills</label>
        </div>

        <div style={{marginBottom:12}}>
          <label style={qcLabelStyle}>Header Color (default: by position)</label>
          {HEADER_COLOR_ROWS.map((row, ri) => (
            <div key={ri} style={{display:'flex',gap:6,flexWrap:'wrap',marginTop:ri?6:0}}>
              {row.map(name => {
                const active = headerColorOverride === name;
                return (
                  <button key={name} type="button" title={name} aria-label={`Header colour ${name}`}
                    onClick={() => setHeaderColorOverride(active ? '' : name)}
                    style={{
                      width: 26, height: 26, borderRadius: 6, cursor: 'pointer', background: OVERRIDE_HEADER_COLORS[name],
                      border: active ? '2px solid #fff' : '1px solid rgba(255,255,255,0.2)',
                    }} />
                );
              })}
            </div>
          ))}
        </div>

        <div style={{display:'flex',alignItems:'center',gap:8,marginBottom:12,textAlign:'left'}}>
          <input type="checkbox" id="qc-pitch" checked={showPitchPosition} onChange={e=>setShowPitchPosition(e.target.checked)} style={{cursor:'pointer'}} />
          <label htmlFor="qc-pitch" style={{fontSize:11.5,color:'#cbd5e1',cursor:'pointer'}}>Replace GBE card with pitch position diagram</label>
        </div>

        {/* Pitch style — the original 13-dot diagram, or the Player Pager's
            labelled landscape pitch (same renderer, so both cards agree), which
            also takes an optional heatmap layer exactly like the pager. Only
            meaningful when the pitch replaces GBE, so hidden until then. */}
        {showPitchPosition && (
          <div style={{marginBottom:12,textAlign:'left',border:'1px solid #1e2d45',borderRadius:6,padding:10}}>
            <div style={{fontSize:11,fontWeight:700,color:'#cbd5e1',marginBottom:6}}>Pitch style</div>
            <div style={{display:'flex',gap:6}}>
              {[['classic','Classic dots'],['heat','Pager / heatmap']].map(([val,label])=>(
                <button key={val} type="button" onClick={()=>setPitchStyle(val)}
                  style={{flex:1,padding:'7px 0',borderRadius:5,fontSize:10.5,fontWeight:700,cursor:'pointer',
                          border:`1px solid ${pitchStyle===val?'#3b7de8':'#1e2d45'}`,
                          background:pitchStyle===val?'#0e2040':'transparent',
                          color:pitchStyle===val?'#60a5fa':'#8b98ad'}}>{label}</button>
              ))}
            </div>
            {pitchStyle==='heat' && (
              <div style={{marginTop:10}}>
                <div style={{display:'flex',alignItems:'center',gap:8}}>
                  <label style={{flex:1,cursor:'pointer',fontSize:10.5,fontWeight:700,padding:'7px 10px',
                                 borderRadius:5,textAlign:'center',
                                 border:`1px solid ${heatRaw?'#3b7de8':'#1e2d45'}`,
                                 background:heatRaw?'#0e2040':'transparent',
                                 color:heatRaw?'#60a5fa':'#8b98ad'}}>
                    {heatRaw ? 'Heatmap loaded ✓' : 'Upload heatmap (optional)'}
                    <input type="file" accept="image/*" style={{display:'none'}}
                      onChange={e=>{
                        const f=e.target.files&&e.target.files[0];
                        if(!f)return;
                        const r=new FileReader();
                        r.onload=async(ev)=>{
                          const raw=String(ev.target.result);
                          setHeatRaw(raw);
                          setHeatmapDataUrl(heatExtract ? await extractHeat(raw) : raw);
                        };
                        r.readAsDataURL(f);
                        e.target.value='';
                      }} />
                  </label>
                  {heatRaw && (
                    <button type="button" onClick={()=>{setHeatRaw('');setHeatmapDataUrl('');}}
                      style={{padding:'7px 10px',background:'none',border:'1px solid #1e2d45',
                              borderRadius:5,color:'#f87171',fontSize:11,cursor:'pointer'}}>✕</button>
                  )}
                </div>
                {heatRaw && (
                  <>
                    <div style={{display:'flex',alignItems:'center',gap:8,marginTop:8}}>
                      <input type="checkbox" id="qc-heat-extract" checked={heatExtract}
                        onChange={async e=>{
                          const v=e.target.checked;
                          setHeatExtract(v);
                          setHeatmapDataUrl(v ? await extractHeat(heatRaw) : heatRaw);
                        }} style={{cursor:'pointer'}} />
                      <label htmlFor="qc-heat-extract" style={{fontSize:10.5,color:'#cbd5e1',cursor:'pointer'}}>Strip the pitch background (keep the heat only)</label>
                    </div>
                    <div style={{display:'flex',alignItems:'center',marginTop:6}}>
                      <span style={{fontSize:10.5,color:'#94a3b8',width:54,flexShrink:0}}>Strength</span>
                      <input type="range" min="15" max="100" value={heatOpacity}
                        onChange={e=>setHeatOpacity(e.target.value)}
                        style={{flex:1,accentColor:'#3b7de8'}} />
                      <span style={{fontSize:10.5,color:'#64748b',width:34,textAlign:'right'}}>{heatOpacity}%</span>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        )}

        {/* Position colours — only meaningful when the pitch replaces GBE, so it
            stays hidden until that toggle is on. On the heat-style pitch LCB and
            RCB both feed the single CB slot. */}
        {showPitchPosition && (
          <div style={{marginBottom:12,textAlign:'left',border:'1px solid #1e2d45',borderRadius:6,padding:10}}>
            <div style={{fontSize:11,fontWeight:700,color:'#cbd5e1',marginBottom:6}}>Position colours</div>
            <div style={{display:'grid',gridTemplateColumns:'repeat(2,1fr)',gap:6}}>
              {[['GK','Goalkeeper'],['LB','Left Back'],['LCB','Left Centre Back'],['RCB','Right Centre Back'],
                ['RB','Right Back'],['LWB','Left Wingback'],['RWB','Right Wingback'],['DM','Defensive Mid'],
                ['CM','Central Mid'],['AM','Attacking Mid'],['LW','Left Winger'],['RW','Right Winger'],
                ['ST','Striker']].map(([slot,label])=>(
                <div key={slot}>
                  <div style={{fontSize:9.5,color:'#9ca3af',marginBottom:2}}>{label}</div>
                  <select style={{...qcInputStyle,fontSize:10.5,padding:'5px 7px'}}
                    value={positionColors[slot]||''}
                    onChange={e=>{
                      const next={...positionColors};
                      if(e.target.value) next[slot]=e.target.value; else delete next[slot];
                      setPositionColors(next);
                    }}>
                    <option value="">Auto / Default (Grey)</option>
                    <option value="Primary">Primary (Dark Green)</option>
                    <option value="Secondary">Secondary (Green)</option>
                    <option value="Third">Third (Light Green)</option>
                    <option value="Fourth">Fourth (Yellow)</option>
                    <option value="Fifth">Fifth (Amber)</option>
                    <option value="Sixth">Sixth (Orange)</option>
                    <option value="Seventh">Seventh (Red)</option>
                  </select>
                </div>
              ))}
            </div>
            <div style={{fontSize:10,color:'#64748b',marginTop:6,lineHeight:1.4}}>
              Leave every slot on Auto to keep the automatic colouring from the player's positions.
            </div>
          </div>
        )}

        {/* GBE calculator overrides — collapsed by default so the panel stays short. */}
        <div style={{marginBottom:12,textAlign:'left'}}>
          <button onClick={()=>setShowGbeEdit(v=>!v)}
            style={{width:'100%',padding:'7px 0',borderRadius:6,border:'1px solid #1e2d45',background:'transparent',color:'#93c5fd',fontSize:11,fontWeight:700,cursor:'pointer'}}>
            {showGbeEdit ? '▾' : '▸'} Edit GBE calculation
          </button>
          {showGbeEdit && (
            <div style={{marginTop:8,border:'1px solid #1e2d45',borderRadius:6,padding:10}}>
              <div style={{display:'grid',gridTemplateColumns:'repeat(2,1fr)',gap:6}}>
                {[['band','League Band (1-6)'],['domPts','Domestic Apps pts'],['contPts','Continental pts'],
                  ['lqPts','League Quality pts'],['finishPts','League Finish pts'],['progPts','Finish/Prog pts'],
                  ['total','Total pts (overrides sum)']].map(([k,label])=>(
                  <div key={k}>
                    <div style={{fontSize:9.5,color:'#9ca3af',marginBottom:2}}>{label}</div>
                    <input type="number" style={{...qcInputStyle,fontSize:10.5,padding:'5px 7px'}}
                      value={gbeOv[k]==null?'':gbeOv[k]} placeholder="Auto"
                      onChange={e=>{
                        const next={...gbeOv};
                        if(e.target.value==='') delete next[k]; else next[k]=e.target.value;
                        setGbeOv(next);
                      }} />
                  </div>
                ))}
              </div>
              <div style={{fontSize:10,color:'#64748b',marginTop:6,lineHeight:1.4}}>
                Blank uses the calculated value. Editing any component re-totals automatically; set Total only to force a figure that doesn't match its parts.
              </div>
            </div>
          )}
        </div>

        <div style={{marginBottom:12,textAlign:'left'}}>
          <div style={{display:'flex',alignItems:'center',gap:8}}>
            <input type="checkbox" id="qc-esc" checked={escOverride} onChange={e=>setEscOverride(e.target.checked)} style={{cursor:'pointer'}} />
            <label htmlFor="qc-esc" style={{fontSize:11.5,color:'#cbd5e1',cursor:'pointer'}}>Force ESC eligible</label>
          </div>
          {escOverride && (
            <select style={{...qcInputStyle,marginTop:6}} value={escReason} onChange={e=>setEscReason(e.target.value)}>
              <option value="">Auto — use detected reason</option>
              {ESC_REASON_OPTIONS.map(r => <option key={r} value={r}>{r}</option>)}
            </select>
          )}
          <div style={{fontSize:10,color:'#64748b',marginTop:4,lineHeight:1.4}}>
            Shows the ⚡ ESC Eligible line even when the data doesn't flag it.
          </div>
        </div>

        <div style={{marginBottom:12}}>
          <label style={qcLabelStyle}>Team Name</label>
          <input style={qcInputStyle} value={teamOverride} onChange={e=>setTeamOverride(e.target.value)} placeholder={player.team} />
        </div>

        <div style={{marginBottom:12}}>
          <label style={qcLabelStyle}>Display Club (badge + league)</label>
          {teamPick ? (
            <div style={{display:'flex',alignItems:'center',gap:8}}>
              <div style={{...qcInputStyle,display:'flex',alignItems:'center',justifyContent:'space-between',gap:8}}>
                <span style={{overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>
                  {teamPick.team}<span style={{color:'#64748b'}}> — {teamPick.league || '—'}</span>
                </span>
              </div>
              <button type="button" onClick={() => { setTeamPick(null); setTeamPickQuery(''); }}
                style={{padding:'6px 10px',background:'none',border:'1px solid #1e2d45',borderRadius:6,color:'#f87171',fontSize:11,cursor:'pointer',flexShrink:0}}>✕</button>
            </div>
          ) : (
            <>
              <input style={qcInputStyle} value={teamPickQuery}
                     onChange={e=>setTeamPickQuery(e.target.value)} placeholder="Search any club…" />
              {teamPickQuery.trim().length >= 2 && (
                <div style={{border:'1px solid #1e2d45',borderRadius:6,marginTop:4,maxHeight:168,overflowY:'auto',background:'#0e1e38'}}>
                  {teamPickChoices.length ? teamPickChoices.map(t => (
                    <div key={`${t.team}|${t.league}`}
                         onClick={() => { setTeamPick(t); setTeamPickQuery(''); }}
                         style={{padding:'6px 9px',fontSize:11.5,color:'#e2e8f4',cursor:'pointer',borderBottom:'1px solid #13233d'}}>
                      {t.team}<span style={{color:'#64748b'}}> — {t.league || '—'}</span>
                    </div>
                  )) : (
                    <div style={{padding:'6px 9px',fontSize:11,color:'#64748b'}}>No match.</div>
                  )}
                </div>
              )}
            </>
          )}
          <div style={{fontSize:10,color:'#64748b',marginTop:4,lineHeight:1.4}}>
            Swaps club name, badge, league name and flag. Stats stay from the selected season.
          </div>
        </div>

        <div style={{marginBottom:12}}>
          <label style={qcLabelStyle}>Position Label</label>
          <input style={qcInputStyle} value={posLabelOverride} onChange={e=>setPosLabelOverride(e.target.value)} placeholder="e.g. Right Back, Striker…" />
        </div>

        <div style={{marginBottom:12}}>
          <label style={qcLabelStyle}>Player Photo</label>
          <div style={{display:'flex',alignItems:'center',gap:8}}>
            <label style={{flex:1,padding:'6px 10px',background:'#0e1e38',border:'1px solid #1e2d45',borderRadius:6,color:'#94a3b8',fontSize:11.5,cursor:'pointer',textAlign:'center'}}>
              {uploadedPhotoDataUrl ? '✓ Photo uploaded' : 'Upload image…'}
              <input type="file" accept="image/*" onChange={handlePhotoUpload} style={{display:'none'}} />
            </label>
            {uploadedPhotoDataUrl && (
              <button type="button" onClick={() => setUploadedPhotoDataUrl('')}
                style={{padding:'6px 10px',background:'none',border:'1px solid #1e2d45',borderRadius:6,color:'#f87171',fontSize:11,cursor:'pointer'}}>✕</button>
            )}
          </div>
        </div>

        {((halfTeamContext && physicalTileMode === 'off') || physicalTileMode === 'replace') && (
          <div style={{marginBottom:12}}>
            <div style={{display:'flex',justifyContent:'space-between',alignItems:'baseline'}}>
              <label style={{...qcLabelStyle,marginBottom:0}}>Biography (optional)</label>
              <span style={{fontSize:10,color: biography.length > BIO_MAX_LENGTH - 20 ? '#f87171' : '#64748b'}}>{biography.length} / {BIO_MAX_LENGTH}</span>
            </div>
            <textarea style={{...qcInputStyle,minHeight:60,resize:'vertical',marginTop:4}} value={biography} maxLength={BIO_MAX_LENGTH} onChange={e=>setBiography(e.target.value.slice(0,BIO_MAX_LENGTH))} placeholder="Short bio to fill the space next to Team Context…" />
          </div>
        )}

        {((halfTeamContext && physicalTileMode === 'off') || physicalTileMode === 'replace') && (
          <div style={{marginBottom:12}}>
            <label style={qcLabelStyle}>Scout Status (optional)</label>
            <div style={{display:'flex',gap:6}}>
              {[
                { label: 'High Priority', bg: '#14532d', fg: '#bbf7d0', border: '#22c55e' },
                { label: 'Monitor', bg: 'rgba(134,239,172,0.15)', fg: '#86efac', border: '#4ade80' },
                { label: 'Database', bg: 'rgba(234,179,8,0.15)', fg: '#fde047', border: '#eab308' },
              ].map(opt => (
                <button key={opt.label} type="button"
                  onClick={() => {
                    const next = scoutStatus === opt.label ? '' : opt.label;
                    setScoutStatus(next);
                    if (next && biography.length > 248) setBiography(biography.slice(0, 248));
                  }}
                  style={{
                    flex: 1, fontSize: 10.5, fontWeight: 700, padding: '7px 4px', borderRadius: 6, cursor: 'pointer',
                    background: opt.bg, color: opt.fg,
                    border: scoutStatus === opt.label ? `2px solid ${opt.border}` : '1px solid transparent',
                    opacity: scoutStatus && scoutStatus !== opt.label ? 0.5 : 1,
                  }}>{opt.label}</button>
              ))}
            </div>
          </div>
        )}

        <div style={{display:'flex',gap:10,justifyContent:'center',marginTop:20}}>
          <button onClick={handleDownload} disabled={downloading}
            style={{background:'#0e2a1c',border:'1px solid #22c55e',color:'#86efac',borderRadius:6,padding:'8px 18px',fontSize:12,fontWeight:700,cursor:'pointer',opacity:downloading?0.6:1}}>
            {downloading ? 'Generating…' : '⬇ Download 1920×1080'}
          </button>
          <button onClick={onClose}
            style={{background:'none',border:'1px solid #1e2d45',color:'#94a3b8',borderRadius:6,padding:'8px 14px',fontSize:12,cursor:'pointer'}}>Close</button>
        </div>
      </div>
    </div>
  );
}
