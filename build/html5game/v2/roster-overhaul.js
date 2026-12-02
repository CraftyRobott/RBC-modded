/* RBC27 procedural college rosters / defensive roles.
 * Load after RetroBowl.js, before GameMaker_Init().
 * Community CSV overrides opening rosters and fresh exhibitions; blank
 * attributes remain procedural and existing dynasty saves remain authoritative.
 * Native positions remain compatible with GameMaker's save/player engine:
 * OLB/MLB use native position 7; CB/DB/S use native 8/9 with rb_depth_pos.
 */
(function(root) {
  'use strict';
  if (!root || root.__rbc27RosterOverhaul) return;
  root.__rbc27RosterOverhaul = true;
  var ACTIVE = 24, CAP = 30, CLASS_MAX = 8;
  var baseSlots = ['QB','RB','WR','WR','WR','TE','OL','OL','OL','OL','OL',
    'DL','DL','DL','DL','OLB','OLB','MLB','DB','DB','S','S','K','P'];
  var roleCaps = {
    QB:[7,10,10,10], RB:[10,9,6,9], WR:[10,6,10,8],
    TE:[7,8,8,10], OL:[5,10,10,10], DL:[7,8,10,10],
    OLB:[9,6,8,10], MLB:[9,6,8,10], DB:[9,8,10,10],
    S:[9,8,10,10], K:[7,10,10,10], P:[7,10,10,10]
  };
  function clamp(v,lo,hi) { return Math.max(lo,Math.min(hi,Number(v)||0)); }
  function posNative(p) { return ({QB:1,RB:2,TE:3,WR:4,OL:5,DL:6,LB:7,
    OLB:7,MLB:7,DB:8,S:9,K:10,P:10})[p]||8; }

  // Use a reusable full male-name pool rather than the native sequential
  // cursor, which can stick on its final entry after many schools are seeded.
  var proceduralFirstNames = ["A.J.","A.Q.","A.T.","A'Shawn","Aaron","Abdul","Abdullah","Abraham","Abry","Adam","Adarius","Adedayo","Adetokunbo","Adolphus","Adoree","Adrian","Ahkello","Ahmad","Aidan","AJ","Akayleb","Akeem","Akiem","Al","Al-Quadin","Alaric","Albert","Aldrick","Alec","Alejandro","Alex","Alexander","Alfredo","Ali","Alijah","Alim","Allen","Alohi","Alontae","Alshon","Alton","Alvin","Amani","Amare","Amari","Amba","Ambry","Ameer","Amen","Amik","Amon-Ra","Andre","Andreas","Andrew","Andrus","Andy","Anfernee","Angelo","Anree","Anthony","Antoine","Antonio","Antwaun","Aqib","Ar'Darius","ArDarius","Arden","Arik","Arlington","Armani","Armon","Arnold","Arron","Arryn","Arthur","Artie","Asante","Ashton","Ashtyn","Auden","Austin","Avery","Aviante","Avonte","Ayo","Azeez","Azur","B.J.","B.W.","Badara","Bailey","Baker","Bam","Barkevious","Baron","Bashaud","Baylon","Beau","Ben","Benardrick","Benjamin","Benjie","Bennett","Bennie","Benny","Benson","Benton","Bernhard","Bilal","Bill","Billy","Binjimen","Bisi","BJ","Blaine","Blair","Blake","Blessuan","Blidi","Bo","Bobby","Boogie","Boston","Boye","Brad","Braden","Bradford","Bradlee","Bradley","Brady","Branden","Brandin","Brandon","Bravvion","Braxton","Brayden","Braylon","Breece","Breeland","Brendan","Brenden","Brennan","Brent","Breon","Breshad","Brett","Brevin","Brian","Briley","Britain","Brittain","Britton","Brock","Broderick","Brook","Brooks","Bruce","Bruno","Bryan","Bryant","Bryce","Brycen","Brynden","Bryson","Bud","Budda","Buddy","Bunchy","Buster","Byron","C.J.","Cade","Caden","Cairo","Cal","Calais","Caleb","Calvin","Cam","Camaron","Cameron","Camryn","Carl","Carlo","Carlos","Carlton","Carroll","Carson","Carter","Case","Casey","Cassius","Caushaud","Cayson","Cedric","Cedrick","CeeDee","Cesar","Cethan","Chad","Chance","Chandler","Chandon","Channing","Chapelle","Charles","Charley","Charlie","Charvarius","Chase","Chasen","Chauncey","Chazz","Chester","Chidobe","Chigoziem","Chris","Christian","Christopher","Chuba","Chuck","Chukwuma","Chuma","CJ","Clark","Clay","Clayton","Clelin","Clifton","Clinton","Clive","Clyde","Coby","Cody","Colby","Cole","Coleman","Colin","Colt","Colton","Connor","Conor","Cooper","Cordale","Cordarrelle","Cordell","Cordrea","Cordy","Corey","Corn","Cornelius","Cornell","Corrion","Cortrelle","Cory","Courtland","Coy","Craig","Cre'von","Creed","Cullen","Curtis","Cyril","Cyrus","D.C","D.J.","D'Andre","D'Angelo","D'Ante","D'Ernest","D'Juan","D'Marco","D'Vonte","D'Wayne","Da'Ron","Da'Shawn","Daelin","DaeSean","Daeshon","Dai'Jean","Dak","Dakari","Dakoda","Dakota","Dallas","Dallin","Dalton","Dalvin","Damar","DaMarcus","Damarion","Damarious","DaMarkus","Damarri","Dameon","Damian","Damien","Damiere","Damion","Damon","Damone","Damontae","Damontre","Dan","Dane","Daniel","Danielle","Danny","Dante","DaQuan","Dare","Dareke","Daren","Darian","Darious","Darius","Darnay","Darnell","DaRon","Darqueze","Darrel","Darrell","Darren","Darrian","Darrick","Darrius","Darron","Darryl","Darrynton","Darwin","Daryl","Daryle","Daurice","Davante","David","Davion","Davis","Daviyon","Davon","Davontae","Dawson","Dawuane","Dax","Daxton","Daylen","Daylon","Dayo","De'Anthony","De'Lance","De'Ondre","De'Vante","De'Vondre","Deadrin","Dean","DeAndre","DeAndrew","Deane","DeAngelo","Deante","Deatrich","Decobie","Dede","Dedrick","Dee","Deebo","DeeJay","DeForest","Deion","Deionte","Dejon","Dekoda","Delanie","Delarrin","Demar","DeMarcus","Demario","DeMarkus","DeMarquis","DeMarvin","Demaryius","Demetric","Demetrius","Demone","Denico","Dennis","Denzel","Denzelle","Deommodore","Deon","Deone","Deonte","Derek","Derick","Derion","Derrek","Derrick","Derrius","Derwin","DeSean","Deshaun","DeShawn","Deshazor","DeShon","DeShone","Desmond","Devante","Devaroe","Deven","Devin","Devine","Devlin","Devon","Devonta","Devontae","Devonte","Dexter","Dez","Dezmon","Dieter","Dieugot","Dillon","Dimitri","Dion","Diontae","Divine","Dixie","DJ","DK","Domata","Domenique","Dominique","Don","Donald","Donell","Donnell","Donnie","Donovan","Dont'a","Dontae","Dontari","Dontario","Dontavius","Donte","Dontrell","Dontrelle","Dorance","Dorian","Dorren","Doug","Doyin","DQ","Drake","Dravon","Dre","Dre'Mont","Drew","Dru","Drue","Duane","Duke","Durham","Duron","Durrant","Dustin","Dwayne","Dyami","Dylan","Dymonte","E.J.","Earl","Earnest","Easton","Ed","Eddie","Eddy","Efe","EJ","Elandon","Elerson","Elgton","Eli","Elijah","Elijhaa","Ellis","Emeke","Emmanuel","Eno","Equanimeous","Ereck","Eric","Erik","Ernest","Esezi","Essang","Ethan","Evan","Everson","Eyioma","Ezekiel","Ezra","Fabian","Faion","Feleipe","Felton","Ferrod","Fish","Fletcher","Floyd","Folorunso","Forrest","Foster","Foyesade","Francis","Frank","Frankie","Fred","Freddie","Fredrick","Gabe","Gabriel","Gardner","Gareon","Garett","Garret","Garrett","Gary","Gehrig","Genard","Geno","Geoff","George","Gerald","Geremy","Germain","Germaine","Geron","Geronimo","Gerrit","Giovani","Giovanni","Godwin","Golden","Goolius","Grady","Graham","Grant","Grayland","Greedy","Greg","Gregory","Grover","Grunky","Gunner","Gus","Ha","Haason","Hakeem","Halapoulivaati","Hale","Hamilcar","Hamp","Hamsah","Hardy","Harlan","Harold","Harrison","Harvey","Hassan","Hayden","Henry","Herb","Hercules","Hjalte","Holton","Honiss","Horace","Howard","Hroniss","Hunter","Ian","Ibraheim","Ifeadi","Ifeatu","Ihmir","Ike","Ikem","Iman","Immanuel","Ira","Irv","Irvin","Isaac","Isaiah","Isaiahh","Isaih","Isiah","Israel","Ito","J.C.","J.D.","J.J.","J.P.","J.R.","J.T.","J'Marcus","Ja'Marcus","Ja'Marr","Ja'Quan","Ja'Sir","Ja'Tyre","Ja'Whaun","Ja'Wuan","Jabaal","Jabari","Jabril","Jabrill","Jace","Jack","Jackson","Jacob","Jacobi","Jacoby","Jadeveon","Jaeden","Jaelan","Jaelin","Jaelon","Jahan","Jahlani","Jahleel","Jaire","Jake","Jakeem","Jakob","Jakobi","Jalan","Jaleel","Jalen","Jalyn","Jamaal","Jamal","Jamar","Jamarco","Jamaree","Jamarius","Jameis","Jamel","Jamell","James","Jameson","Jamie","Jamien","Jamil","Jamin","Jamir","Jamison","Jamize","Jamon","JaMycal","Janarius","Janoris","Jaquan","Jaquiski","Jared","Jaret","Jarius","Jaron","Jarrad","Jarran","Jarrell","Jarrett","Jarrod","Jarron","Jarvis","Jashaun","Jashon","Jason","Jatavis","Jauan","Javelin","Javien","Javin","Javon","Javonte","Javorius","Jawaan","Jawill","Jay","Jay-Tee","Jaycee","Jayden","Jaylen","Jaylinn","Jaylon","Jayon","Jayron","Jaytlin","JC","JD","Jedrick","Jeff","Jeffery","Jeffrey","Jelani","Jerald","Jeremiah","Jeremy","Jerick","Jermaine","Jermar","Jerome","Jerrion","Jerry","Jesper","Jesse","Jessie","Jevon","Jhavonte","Jimmie","Jimmy","JJ","JK","Jocquez","Joe","Joejuan","Joel","Joey","John","Johnathan","Johnny","Johnson","JoJo","Jomal","Jon","Jon'Vea","Jonah","Jonas","Jonathan","Jonathon","Jonnu","Jonotthan","Jontre","Jordan","Jordon","Jordyn","Jose","Joseph","Josey","Josh","Joshua","Joshuah","Josiah","Jourdan","JP","JR","JT","Juan","Juanyeh","JuJu","Julian","Julie'n","Julio","Jullian","Jumbo","Jurrell","Justice","Justin","Juston","Juwan","Juwann","Juwon","Jylan","K.J.","K'Lavon","K'Von","K'Waun","Ka'dar","Ka'imi","Kadarius","Kaden","Kahale","Kahlil","Kahzin","Kai","Kaiir","Kalan","Kalani","Kaleb","Kalen","Kalia","Kalif","Kalil","Kalon","Kamaal","Kamalei","Kameron","Kamren","Kamu","Kana'i","Kapri","Kareem","Karl","Kary","Kavon","Kawann","Kaylon","Kayode","Kayvon","KC","Ke'Shawn","Keandre","Keanu","Keaontay","Keaton","Keelan","Keenan","KeeSean","Keion","Keionta","Keisean","Keith","Keke","Kellen","Kelvin","Kemal","Kemoko","Kemon","Ken","Kendall","Kendrick","Kene","Kenjon","Kennedy","Kenneth","Kenny","Kentavius","Kentrell","Kenyan","Kenyon","Kerby","Kermit","Kerrith","Kerry","Kerryon","Ketner","Kevin","Kevon","KhaDarel","Khairi","Khaleke","Khalen","Khalid","Khalil","Khari","Khyiris","Kiko","Kindle","Kingsley","Kiondre","Kirk","Kitt","KJ","Ko","Koa","Kobe","Koda","Kody","Kolton","Korey","Kris","Krishawn","Kristian","Krys","Kurt","Kwamie","Kwity","Kwon","Kyle","Kylen","Kyler","Kylin","Kyren","Kyric","Kyron","Kyzir","L.J.","L.P.","L.T.","L'Jarius","La'Darius","La'el","La'Mical","LaAdrian","LaBryan","Lachavious","Lachlan","LaDarius","Laken","Lamar","Lamarcus","Lamical","Lamont","Lance","Landon","Landry","Lane","Lano","Laquon","Laremy","Larnel","LaRoy","Larrell","Larry","Latavius","Laurent","Laviska","Lavon","Lavonte","Lawrence","Le'Raven","Le'Veon","Lecitus","Lee","Leighton","Leki","Lenny","Leo","Leon","Leonard","Lerentee","LeSean","LeShaun","LeVante","Levi","Levine","Lewis","Liam","Lil'Jordan","Linval","LJ","Lloyd","Lo","Logan","Lonnie","Lorenzo","Lucas","Lukas","Luke","Luq","Lynn","M.J.","Mac","Mack","Mackensie","Madre","Makai","Makinton","Malachi","Malcolm","Malcom","Maliek","Malik","Manasseh","Manny","Marcedes","Marcel","Marcelino","Marcell","Marco","Marcus","Margus","Mario","Mark","Marken","Markus","Marlon","Marqise","Marquel","Marquez","Marqui","Marquis","Marquise","Marshal","Marshall","Marshon","Martez","Martin","Martinas","Marvell","Marvin","Mason","Matt","Matthew","Matthias","Maurice","Maurkice","Max","Maxx","Mazzi","McTelvin","Mecole","Mekhi","Melvin","Micah","Michael","Micheal","Micky","Mik'Quan","Mika","Mike","Miles","Miller","Milton","Minkah","Mitch","Mitchell","MJ","Mo","Mohamed","Montae","Montaric","Montez","Montravius","Montre","Montrel","Montrell","Monty","Moral","Morgan","Morris","Mose","Mychal","MyCole","Myjai","Mykal","Myles","MyQuon","Myron","N'Keal","Nahshon","Najee","Nakobe","Nasir","Nate","Nathan","Natrell","Natrez","Nazair","Nazeeh","Ndamukong","Neal","Neiko","Neil","Nelson","Nephi","Netane","Neville","Nevin","Nicholas","Nick","Nickell","Nico","Nigel","Nik","Nikola","Niles","Noah","Nolan","Nsimba","Nydair","Nyheim","Nyqwan","O.J.","Obi","Obinna","Odafe","Oday","Odell","Ogbonnia","OJ","Olabisi","Olamide","Olasunkanmi","Oli","Olisaemeka","Olive","Olivier","Oren","Orion","Orlando","Osa","Oshane","Otaro","Otito","P.J.","Parker","Parris","Parry","Pat","Patrick","Paul","Paulson","Paxton","Payton","Penei","Percy","Pernell","Perrion","Pete","Peter","Peyton","Pharaoh","Pharoah","Pharoh","Phidarian","Phil","Philip","Phillip","Picasso","Pierre","PJ","Poona","Porter","Pressley","Preston","Prince","Qadree","Quandre","Quartney","Quatro","Quay","Quentin","Quenton","Quez","Quincy","Quinn","Quinnen","Quintez","Quinton","Qwuantrezz","Ra'Shaun","Racey","Rachaad","Raekwon","Raheem","Rakeem","Raleigh","Ramon","Randall","Randy","Raphael","Rashaad","Rashaan","Rashad","Rashan","Rashard","Rashawn","Rashede","Rasheed","Rasheem","Rashid","Rashod","Rasul","Raven","Ray","Ray-Ray","Raymond","Rayshad","Rayshawn","Rees","Reggie","Reid","Renell","Reshad","Reuben","Rex","Rhamondre","Rhett","Ricardo","Richard","Richie","Rick","Ricky","Rico","Rigoberto","Riley","River","RJ","Rob","Robbie","Robby","Robert","Robertson","Roc","Rock","Rod","Rodarius","Roderic","Roderick","Rodger","Rodney","Rodrigo","Roger","Rolan","Romello","Romeo","Ron","Ronald","Rondale","Ronnie","Rontez","Roosevelt","Roquan","Ross","Roubbens","Roy","Royce","Rudy","Russ","Russell","Ryan","Ryder","Ryquell","Rysen","Saahdiq","Sadarius","Saeed","Saivion","Salvon","Sam","Samaje","Sammis","Sammy","Samori","Samson","Samuel","Santos","Saquan","Saquon","Scott","Scottie","Scotty","Sean","Sebastian","Segun","Senio","Senorise","Sergio","Seth","Sewo","Shaka","Shakial","Shalom","Shamar","Shane","Shaq","Shaquem","Shaquil","Shaquill","Shaquille","Shareef","Sharif","Sharrod","Shaun","Shawn","Shelby","Sheldon","Sheldrick","Shemar","Sherrick","Shi","Shilique","Shon","Shy","Sidney","Silas","Simeon","Simi","Simon","Sione","Siran","Skai","Skylar","Skyy","Snoop","Solomon","Sony","Spencer","Stanley","Stantley","Star","Stefen","Stefon","Step","Stephen","Stephon","Stephone","Sterling","Steve","Steven","Stone","Storm","Sylvester","T.J.","T.Y.","Ta'Quon","Taco","Tae","Tahir","Taiwan","Taj","Tajae","Takkarist","Talanoa","Tanner","Tanoh","Tanzel","Tarell","Tarik","Tariq","Taron","Tarron","Tarvarius","Tarvarus","Tashaun","Taven","Taveze","Tavierre","Tavon","Tay","Taybor","Taylor","Taysom","Taywan","Teagan","Teair","Ted","Tedarrell","Teddy","Tedric","Tee","Teez","Tegray","Tejan","Tenny","Terence","Terez","Terrace","Terrance","Terrel","Terrell","Terrence","Terron","Terry","Tershawn","Teton","Tevaughn","Teven","Tevin","Tevon","Thaddeus","Thayer","Theo","Thomas","Thurston","Tim","Tito","TJ","Toa","Todd","Tom","Tomasi","Tommy","Tony","Torry","Trace","Tracy","Trae","Trai","Tramaine","Tramon","Travin","Travis","Travon","Trayone","Trayveon","Trayvon","Tre","Tre'Davious","Tre'Quan","Tremaine","Tremayne","Tremon","Trent","Trenton","Trequan","Tress","Trestan","Trevis","Trevon","Trevor","Trey","Treylon","Treyvon","Trill","Trinity","Trishton","Tristan","Tristin","Troy","Troymaine","Trumaine","Trystan","Trysten","Tua","Tucker","Tutu","Tuzar","Ty","Ty'Son","Tycen","Tye","Tyeler","Tylan","Tyler","Tyquan","Tyrann","Tyre","Tyree","Tyreek","Tyreke","Tyrel","Tyrell","Tyrion","Tyrod","Tyron","Tyrone","Tyson","Tytus","Tyus","Uchenna","Ugo","Ugochukwu","Ulysees","Van","Vance","Vederian","Velus","Ventell","Vernon","Verone","Vi","Vic","Victor","Vince","Vincent","Vinny","Virgil","Vita","Vitaliy","Vitas","Von","Vonn","Vontaze","Vosean","Vyncint","Walker","Walt","Walter","Wan'Dale","Wayne","Wendell","Wes","Wesley","Weston","Whitney","Wil","Will","William","Willie","Willington","Wilton","Wyatt","Xavien","Xavier","Yannick","Yasir","Yetur","Yodny","Yosuah","Younghoe","Yurik","Yusuf","Za'Darius","Zach","Zachary","Zack","Zaire","Zak","Zamir","Zander","Zane","Zaquandre","Zaven","Zay","Zayne","Zech","Zhai","Ziggy","Zion","Zyon"];
  function assignProceduralName(player,preferredName) {
    if(!player||preferredName)return player;
    var existing=String(player.name||'').trim();
    var surname=existing.replace(/^\S+\s*/, '').trim();
    if(!surname)surname='Williams';
    player.name=proceduralFirstNames[Math.floor(Math.random()*proceduralFirstNames.length)]+' '+surname;
    return player;
  }
  // Current stars are derived from the four 1-10 ability bars.
  // Each four-point band is half a star; retain the existing upper-bound
  // convention (20%=1, 40%=2, 60%=3, 80%=4, 100%=5).
  function starsFromFour(p,fields){
    if(!p||!fields.every(function(k){return Number.isFinite(Number(p[k]));}))
      return null;
    var total=fields.reduce(function(v,k){return v+clamp(Number(p[k]),0,10);},0);
    return clamp(Math.ceil(total/4)/2,.5,5);
  }
  function starsFromSkills(p){
    return starsFromFour(p,['rbSpeed','rbStrength','rbSkill','rbStamina'])||1;
  }
  function potentialFromSkills(p){
    return starsFromFour(p,['rbMaxSpeed','rbMaxStrength','rbMaxSkill','rbMaxStamina']);
  }
  root.rb_dynasty_current_stars=starsFromSkills;
  function installSkills(p,stars){return applyTalentBand(p,stars);}
  // Tier names are explicit when supplied by the project; prestige is the
  // fallback for programs that were not named in the guide.
  var fbsTiers = {
    1:'Oregon|Ohio State|Indiana|Texas|Notre Dame|Ole Miss|Miami|LSU|Texas Tech|Oklahoma|Georgia|Texas A&M|Alabama',
    2:'USC|BYU|Tennessee|Missouri|Michigan|Louisville|Florida|Washington|Virginia|SMU|Penn State|Nebraska|Houston|Clemson|Auburn|South Carolina|Florida State|Virginia Tech|Utah|Mississippi State',
    3:'Oklahoma State|UCLA|Arizona|Vanderbilt|UCF|Pitt|Minnesota|Kentucky',
    4:'North Carolina|NC State|Boston College',
    5:'Delaware|Kennesaw State|Sacramento State|Missouri State|Sam Houston|Jacksonville State|New Mexico State'
  };
  var fcsTiers = {
    1:'North Dakota State|South Dakota State|Montana|Montana State',
    2:'Idaho|Villanova|Jackson State|Florida A&M|William & Mary',
    3:'Wofford|Mercer|Eastern Washington|Richmond',
    4:'San Diego|Duquesne|Drake'
  };
  function tierNameMatch(groups,name) {
    for(var k in groups)if(Object.prototype.hasOwnProperty.call(groups,k) &&
       groups[k].split('|').indexOf(name)>=0)return Number(k);
    return 0;
  }
  function isFCSTeam(team) {
    if(!team)return false;
    var uid=Number(ds_map_find_value(team,'uid'));
    if(uid>=299)return false; // D2 is not FCS.
    var confId=Number(ds_map_find_value(team,'conference'));
    var name=String(ds_map_find_value(team,'name')||'').trim();
    // Former FCS programs now playing FBS should never receive FCS scaling.
    if(['Jacksonville State','Kennesaw State','Delaware','Missouri State',
        'Sam Houston','Sacramento State'].indexOf(name)>=0)return false;
    return uid===217||[21,24,25,26,27,28,29,30,31,32,33,34,35,36,37,38].indexOf(confId)>=0;
  }
  // FBS opening quality follows the CFB27 tier map above. Schools not
  // explicitly mapped use their supplied 2026 offense/defense baseline;
  // FCS and D2 also use that baseline with program prestige adjustments.
  // This is opening-day talent only, not a permanent gameplay modifier.
  function rosterDivision(m,t){
    if(Number(ds_map_find_value(t,'uid'))>=299)return 3;
    try {var d=Number(gml_Script_s_get_subdivision(m,m,t));if(d>=1&&d<=3)return d;}catch(e){}
    return isFCSTeam(t)?2:1;
  }
  function teamBaseline(t,side){
    var v=Number(ds_map_find_value(t,side));
    return Number.isFinite(v)&&v>=1&&v<=10?v:5;
  }
  function prestigeTier(m,t){
    var d=rosterDivision(m,t),name=String(ds_map_find_value(t,'name')||'').trim();
    var off=teamBaseline(t,'offense'),def=teamBaseline(t,'defense');
    // D2's authored opening ratings use a 2.0-4.5 scale; the other
    // divisions' authored starting ratings are on the full 1-10 scale.
    var low=d===3?2:1,high=d===3?4.5:10;
    var baseline=clamp(((off+def)/2-low)/(high-low),0,1);
    var stored=Number(ds_map_find_value(t,'rb_nil_prestige'));
    var hasPrestige=ds_map_exists(t,'rb_nil_prestige')&&
      Number.isFinite(stored)&&stored>=20&&stored<=100;
    var p=hasPrestige?stored:20+80*baseline;
    var named=d===1?tierNameMatch(fbsTiers,name):
      d===2?tierNameMatch(fcsTiers,name):0;
    // Prestige can push an unlisted school across a tier boundary, but
    // does not override an explicitly assigned CFB27/FCS tier.
    var quality=clamp(baseline+(hasPrestige?.30*(p-60)/80:0),0,1);
    var tier=named||(quality>=.85?1:quality>=.67?2:
      quality>=.49?3:quality>=.28?4:5);
    var conf=rb_nil_conference(m,t)||{level:1};
    return {p:p,division:d,fcs:d===2,d2:d===3,level:conf.level,
      tier:tier,off:off,def:def,tierSource:named?'named':'baseline',
      budget:400000+((p-20)/80)*18000000};
  }
  // Target team ratings are actual eleven-player averages, not a
  // reputation bonus painted over identical rosters. A tier-one program
  // averages roughly 4.5 stars, while tier five is close to 1-1.5.
  var openingTierTarget=[0,4.58,3.78,3.02,2.18,1.32];
  function openingTarget(info,index){
    var delta=info.off-info.def;
    var bias=index<11?clamp(delta*.065,-.35,.35):
      index<22?clamp(-delta*.065,-.35,.35):0;
    var prestigeBias=clamp((info.p-60)/80,-.5,.5)*.42;
    return clamp(openingTierTarget[info.tier]+prestigeBias+bias,1,5);
  }
  function initialStars(info,index){
    // Players on the same roster are not interchangeable: preserve
    // individual standout athletes and weaker positional groups.
    var spread=(Math.random()+Math.random()-1)*1.10;
    return clamp(Math.round((openingTarget(info,index)+spread)*2)/2,1,5);
  }
  // Current and potential attributes follow the exact freshman-admissions
  // star bands. Individual attributes and displayed star tiers are distinct.
  function applyTalentBand(player,star){
    if(!player)return player;
    var tier=clamp(Math.round(Number(star)||1),1,5);
    var bands={1:[1,3,4,6,0,0],2:[2,4,6,8,4,6],3:[3,5,7,9,5,7],
      4:[4,6,8,10,6,8],5:[5,8,10,10,0,0]};
    var b=bands[tier],boost=tier>=2&&tier<=4?Math.floor(Math.random()*4):-1;
    ['rbSpeed','rbStrength','rbSkill','rbStamina'].forEach(function(field,i){
      var min=i===boost?b[4]:b[0],max=i===boost?b[5]:b[1];
      var actual=min+Math.floor(Math.random()*(max-min+1));
      var potential=tier===5?10:b[2]+Math.floor(Math.random()*(b[3]-b[2]+1));
      player[field]=actual;
      player['rbMax'+field.slice(2)]=Math.max(actual,potential);
    });
    player.rb_talent_tier=tier;
    player.stars=starsFromSkills(player);
    player.potential=potentialFromSkills(player)||player.stars;
    return player;
  }
  root.rb_dynasty_apply_talent_band=applyTalentBand;
  // Incoming recruits retain the exact admissions stat bands (a new
  // five-star recruit starts at 5-8 per bar). Opening rosters represent
  // established programs, including upperclassmen who have already
  // developed those abilities, so use real bars to express their rating.
  function developOpeningAthlete(player,desiredStars){
    if(!player)return player;
    var stars=clamp(Math.round(desiredStars*2)/2,1,5);
    var fields=['rbSpeed','rbStrength','rbSkill','rbStamina'];
    var caps=roleCaps[player.pos]||[10,10,10,10],values=[],total=0;
    var age=Number(player.age);
    if(!Number.isFinite(age)||age<18||age>21)age=18+Math.floor(Math.random()*4);
    if(stars===5&&age<20)age=20+Math.floor(Math.random()*2);
    else if(stars===4&&age<19)age=19+Math.floor(Math.random()*3);
    player.age=age;
    fields.forEach(function(key,i){
      values[i]=clamp(Math.round(Number(player[key])||1),1,caps[i]);
      total+=values[i];
    });
    var min=(stars-.5)*8+1,max=Math.min(stars*8,
      caps.reduce(function(sum,cap){return sum+cap;},0));
    // Higher ratings require correspondingly higher REAL attributes.
    min=Math.min(min,max);
    var goal=clamp(max-Math.floor(Math.random()*Math.min(4,max-min+1)),min,max);
    var attempts=0;
    while(total<goal&&attempts++<40){
      var possibilities=[];
      for(var i=0;i<4;i++)if(values[i]<caps[i])possibilities.push(i);
      if(!possibilities.length)break;
      // Fill relatively weaker bars before topping off the strongest bar.
      possibilities.sort(function(a,b){
        return values[a]/caps[a]-values[b]/caps[b];
      });
      var choice=possibilities[Math.floor(Math.random()*Math.min(2,possibilities.length))];
      values[choice]++;total++;
    }
    attempts=0;
    while(total>goal&&attempts++<40){
      var options=[];
      for(var j=0;j<4;j++)if(values[j]>1)options.push(j);
      if(!options.length)break;
      options.sort(function(a,b){return values[b]-values[a];});
      var remove=options[Math.floor(Math.random()*Math.min(2,options.length))];
      values[remove]--;total--;
    }
    fields.forEach(function(key,i){
      player[key]=values[i];
      var maximum='rbMax'+key.slice(2);
      player[maximum]=clamp(Math.max(values[i],Number(player[maximum])||values[i]),values[i],10);
    });
    player.stars=starsFromSkills(player);
    player.potential=potentialFromSkills(player)||player.stars;
    return player;
  }
  // Preserve realistic QB throwing caps separately from the overall tier.
  function tuneGeneratedQB(player,info){
    if(!player||player.pos!=='QB')return player;
    var tier=info&&info.tier||5,limit=[0,8,7,6,5,4][tier]||4;
    var powerMax=limit,accuracyMax=limit;
    if(info&&info.division===1&&tier===1&&info.p>=92){
      var dice=Math.random();
      if(dice<.015)powerMax=10;
      else if(dice<.09)powerMax=9;
      if(Math.random()<.08)accuracyMax=9;
    }
    player.rbStrength=Math.min(Number(player.rbStrength)||1,powerMax);
    player.rbSkill=Math.min(Number(player.rbSkill)||1,accuracyMax);
    var goal=Math.round((Number(player.stars)||1)*8);
    var remaining=Math.min(Math.max(0,goal-player.rbSpeed-player.rbStrength-
      player.rbSkill-player.rbStamina),(10-player.rbSpeed)+(10-player.rbStamina));
    while(remaining>0){
      if(player.rbStamina<10&&(player.rbStamina<=player.rbSpeed||player.rbSpeed>=10))
        player.rbStamina++;
      else if(player.rbSpeed<10)player.rbSpeed++;
      else break;
      remaining--;
    }
    player.stars=starsFromSkills(player);
    player.potential=Math.max(player.stars,Number(player.potential)||player.stars);
    return player;
  }
  function reserveDepth(roster) {
    if(roster.length<=ACTIVE) {
      roster.forEach(function(p){p.rb_reserve=false;});
      return roster;
    }
    // Preserve at least one usable player for each position (including safety).
    var chosen=[],group=Object.create(null);
    roster.forEach(function(p,i){
      if(p && !p.redshirt && Number(p.injuredWeeks||0)<=0) {
        var role=p.pos||'DB';
        if(!group[role] || (Number(p.stars)||0)>(Number(roster[group[role].i].stars)||0))
          group[role]={i:i};
      }
    });
    Object.keys(group).forEach(function(k){chosen.push(group[k].i);});
    var best=roster.map(function(p,i){return {p:p,i:i};}).filter(function(v){
      return chosen.indexOf(v.i)<0 && !v.p.redshirt;
    }).sort(function(a,b){return Number(b.p.stars||0)-Number(a.p.stars||0);});
    best.forEach(function(v){if(chosen.length<ACTIVE)chosen.push(v.i);});
    roster.forEach(function(p,i){p.rb_reserve=chosen.indexOf(i)<0;});
    return roster;
  }
  // Leave legacy CSV routines intact; only route new saves into generation.
  root.rb_year1_positions=baseSlots.slice();
  root.rb_year1_counts=baseSlots.reduce(function(a,p){a[p]=(a[p]||0)+1;return a;},{});
  root.rb_dynasty_positions=baseSlots.slice();
  root.rb_dynasty_reserve_depth=reserveDepth;
  root.rb_league_player_code=posNative;
  root.rb_nil_max_signings=function(){return CLASS_MAX;};
  // Keep the original rolling mod credits and insert the added contributors.
  // This also feeds the game's existing width / wrap calculations.
  var nativeScrollingCredits=root.rb_settings_scrolling_credits;
  if(typeof nativeScrollingCredits==='function') {
    root.rb_settings_scrolling_credits=function(inst,other){
      return nativeScrollingCredits.apply(this,arguments).replace(
        ' - New Star Games Credits - ',
        ' - Trophies by NikeMcSike - Logos by Thomas Edward Brady Jr and Oscar - New Star Games Credits - '
      );
    };
  }
  // Use the same bands for native-generated players and for dynasty JSON.
  // Reopening a prospect should never reroll the actual bars.
  var originalRecruitAbility=root.rb_nil_set_recruit_ability;
  root.rb_nil_set_recruit_ability=function(player,stars){
    var tier=clamp(Math.round(Number(stars)||1),1,5);
    if(player&&ds_exists(player,1)&&
       Number(ds_map_find_value(player,'rb_stat_band_v2'))===tier)return;
    var result=originalRecruitAbility.apply(this,arguments);
    if(!player||!ds_exists(player,1))return result;
    var generated=applyTalentBand({},tier);
    ['speed','strength','skill','stamina'].forEach(function(field){
      var suffix=field.charAt(0).toUpperCase()+field.slice(1);
      ds_map_set(player,field,generated['rb'+suffix]);
      ds_map_set(player,'max_'+field,generated['rbMax'+suffix]);
    });
    ds_map_set(player,'rb_nil_stars',tier);
    ds_map_set(player,'rb_recruit_potential_tier',tier);
    ds_map_set(player,'rb_stat_band_v2',tier);
    return result;
  };
  // The base GameMaker backup tagger treats the THIRD WR as a backup
  // (count >= 3) and groups K and P under native position 10. In college
  // mode three WRs and one of each specialist are active independently.
  var originalTagBackupsInternal=root.gml_Script_s_tag_backups_internal;
  root.gml_Script_s_tag_backups_internal=function(inst,other,roster){
    var result=originalTagBackupsInternal.apply(this,arguments);
    var master;
    try{master=yyInst(inst,other,YYASSET_REF(0x00000062));}catch(e){}
    if(!master||!master.gmlco_mode||!roster||roster===-4||!ds_exists(roster,2))
      return result;
    var counts={WR:0,K:0,P:0};
    for(var i=0;i<ds_list_size(roster);i++){
      var player=ds_list_find_value(roster,i);
      if(!player||!ds_exists(player,1))continue;
      if(ds_map_exists(player,'rb_community_exhibition_uid')){
        ds_map_set(player,'backup',false);continue;
      }
      var pos=Number(ds_map_find_value(player,'position'));
      var role=String(ds_map_find_value(player,'rb_depth_pos')||'');
      if(pos===4)role='WR';
      else if(pos===10 && role!=='P')role='K';
      if(!Object.prototype.hasOwnProperty.call(counts,role))continue;
      if(gml_Script_s_player_benched(inst,other,player)||
         Number(ds_map_find_value(player,'condition'))<0)continue;
      counts[role]++;
      ds_map_set(player,'backup',counts[role]>(role==='WR'?3:1));
    }
    return result;
  };
  // The stock offense has two TE slots (7 and 9). College mode runs
  // 1 TE plus 3 WRs: slot 9 is the slot receiver, not TE2.
  var originalOffensePosition=root.gml_Script_s_set_position_offense;
  root.gml_Script_s_set_position_offense=function(inst,other){
    var result=originalOffensePosition.apply(this,arguments),master,cont;
    try{
      master=yyInst(inst,other,YYASSET_REF(0x00000062));
      cont=yyInst(inst,other,YYASSET_REF(0x00000069));
    }catch(e){return result;}
    if(!master||!master.gmlco_mode||!inst||!inst.gmloffense||
       Number(inst.gmlinum)!==9||!cont||Number(cont.gmldown)>4)
      return result;
    inst.gmlposition=4;
    inst.gmlte_blocking=false;
    var facing=Number(inst.gmlfacing)||1;
    inst.x=Number(cont.gmlx_scrim)-48*facing;
    inst.y=clamp(Number(cont.gmly_scrim)-100,35,565);
    return result;
  };
  // The native engine records stats against the roster map returned here.
  // Map defensive slot identity to our new roles, not the old LB/DB ordering.
  function mappedRoleForSlot(inst) {
    if(!inst||inst.gmloffense)return null;
    var slot=Number(inst.gmlinum);
    if(slot>=1&&slot<=4)return ['DL',slot];
    if(slot===5||slot===6)return ['OLB',slot-4];
    if(slot===10)return ['MLB',1];
    if(slot===7||slot===8)return ['DB',slot-6];
    if(slot===9||slot===11)return ['S',slot===9?1:2];
    return null;
  }
  function rosterRoleLookup(inst,other,roster,role,rank) {
    if(!roster||roster===-4||!ds_exists(roster,2))return -4;
    var seen=0;
    for(var i=0;i<ds_list_size(roster);i++){
      var p=ds_list_find_value(roster,i);
      if(!p||p===-4||!ds_exists(p,1))continue;
      var native=Number(ds_map_find_value(p,'position'));
      var tag=String(ds_map_find_value(p,'rb_depth_pos')||'');
      if(!tag)tag=({1:'QB',2:'RB',3:'TE',4:'WR',5:'OL',
        6:'DL',7:'OLB',8:'DB',9:'S',10:'K'})[native]||'';
      if(tag!==role||ds_map_find_value(p,'backup')||
         Number(ds_map_find_value(p,'condition'))<0||
         gml_Script_s_player_benched(inst,other,p))continue;
      if(++seen===rank)return p;
    }
    return -4;
  }
  // Both the on-field defensive rating lookup and native stat attribution
  // use this consistent depth order. WR3 remains active despite the TE slot.
  var originalPlayerFromRoster=root.gml_Script_s_get_player_by_position_from_roster;
  root.gml_Script_s_get_player_by_position_from_roster=function(inst,other,pos,rank,roster){
    var master;
    try{master=yyInst(inst,other,YYASSET_REF(0x00000062));}catch(e){}
    if(master&&master.gmlco_mode&&inst&&roster&&roster!==-4){
      if(inst.gmloffense&&Number(inst.gmlposition)===4 &&
         Number(pos)===4&&Number(rank)>3)rank=3;
      var role=mappedRoleForSlot(inst);
      if(role){
        var match=rosterRoleLookup(inst,other,roster,role[0],role[1]);
        if(match!==-4)return match;
      }
    }
    return originalPlayerFromRoster.call(this,inst,other,pos,rank,roster);
  };
  var originalCap=root.gml_Script_s_get_roster_cap;
  root.gml_Script_s_get_roster_cap=function(inst,other) {
    return gml_Script_s_is_co_mode(inst,other)?CAP:originalCap.apply(this,arguments);
  };
  var originalMake=root.rb_dynasty_make_player;
  root.rb_dynasty_make_player=function(team,position,star,cost,year,preferredName){
    return assignProceduralName(installSkills(originalMake.call(this,team,position,star,cost,year,preferredName),star),preferredName);
  };

  // Cache one exact-UID, positional-slot index for the entire session.
  var communityPath='html5game/v2/community_rosters.csv';
  var communityTeams=null,communityFallbackAttempted=false;
  var exhibitionRosterCache=new Map(),exhibitionRevision=0;
  function csvRows(text){
    var rows=[],row=[],value='',quoted=false;
    text=String(text||'').replace(/^\uFEFF/,'');
    for(var i=0;i<text.length;i++){
      var c=text[i];
      if(c==='"'){
        if(quoted&&text[i+1]==='"'){value+='"';i++;}
        else quoted=!quoted;
      }else if(c===','&&!quoted){row.push(value);value='';}
      else if((c==='\n'||c==='\r')&&!quoted){
        if(c==='\r'&&text[i+1]==='\n')i++;
        row.push(value);if(row.some(Boolean))rows.push(row);
        row=[];value='';
      }else value+=c;
    }
    if(quoted)throw Error('Unclosed CSV quote');
    if(row.length||value){row.push(value);rows.push(row);}
    return rows;
  }
  function communityNumber(value,min,max){
    if(!/^\d+$/.test(String(value)))return null;
    var n=Number(value);return n>=min&&n<=max?n:null;
  }
  function loadCommunityCsv(text){
    var rows=csvRows(text),header=rows.shift();
    if(!header||header.join(',')!=='Team,First Name,Last Name,Class Year,Position,Skill1,Skill2,Speed,Stamina,PotSkill1,PotSkill2,PotSpeed,PotStamina,Tone,Team UID')
      throw Error('Unexpected community roster header');
    var map=Object.create(null);
    rows.forEach(function(row){
      if(row.length!==15)throw Error('Invalid community CSV row width');
      var uid=communityNumber(row[14],32,99999);
      if(uid===null)throw Error('Invalid community team UID');
      var list=map[uid]||(map[uid]=[]);
      if(list.length>=ACTIVE)throw Error('Too many slots for '+uid);
      list.push(row);
    });
    Object.keys(map).forEach(function(uid){
      if(map[uid].length!==ACTIVE)throw Error('Incomplete slot skeleton for '+uid);
    });
    communityTeams=map;exhibitionRosterCache.clear();exhibitionRevision++;return Object.keys(map).length;
  }
  root.RBC27CommunityRosters={loadCsv:loadCommunityCsv};
  if(typeof root.fetch==='function'){
    root.RBC27CommunityRosterPreload=root.fetch(communityPath,{cache:'default'})
      .then(function(r){if(!r.ok)throw Error('HTTP '+r.status);return r.text();})
      .then(loadCommunityCsv).catch(function(e){
        console.warn('[RBC27 roster] Community preload unavailable',e);
      });
  }
  function communityRowsFor(team){
    if(!communityTeams&&!communityFallbackAttempted&&typeof root.XMLHttpRequest==='function'){
      communityFallbackAttempted=true;
      try{
        var req=new root.XMLHttpRequest();
        req.open('GET',communityPath,false);req.send();
        if(req.status===200||req.status===0)loadCommunityCsv(req.responseText);
      }catch(e){console.warn('[RBC27 roster] Community CSV unavailable',e);}
    }
    return communityTeams&&communityTeams[Number(ds_map_find_value(team,'uid'))];
  }
  function applyCommunityPlayer(p,row){
    if(!row||(!row[1]&&!row[2]&&!row[3]&&!row.slice(5,14).some(Boolean)))return p;
    // Preserve the authored position in metadata; keep the playable 24-slot
    // template (Tulane's submitted extra TE occupies WR3 until corrected).
    p.rb_community_position=row[4];p.rb_community_roster=1;
    if(row[1]&&row[2]){
      p.name=row[1]+' '+row[2];
      p.rb_community_first=row[1];p.rb_community_last=row[2];
    }
    var year=communityNumber(row[3],1,4);
    if(year!==null)p.age=17+year;
    ['Skill','Strength','Speed','Stamina'].forEach(function(field,i){
      var current='rb'+field,maximum='rbMax'+field;
      var v=communityNumber(row[5+i],1,10),max=communityNumber(row[9+i],1,10);
      if(v!==null)p[current]=v;
      p[maximum]=Math.max(Number(p[current])||1,max!==null?max:Number(p[maximum])||10);
    });
    var tone=communityNumber(row[13],0,2);
    if(tone!==null)p.skin=tone;
    p.stars=starsFromSkills(p);p.potential=potentialFromSkills(p)||p.stars;
    p.rb_talent_tier=p.stars;return p;
  }
  function communityNames(p){
    return p.rb_community_first&&p.rb_community_last?
      {first:p.rb_community_first,last:p.rb_community_last}:rb_year1_name_parts(p.name);
  }
  function openingRoster(master,team,year,useCommunity){
    var info=prestigeTier(master,team),roster=[],rows=useCommunity?communityRowsFor(team):null;
    for(var i=0;i<baseSlots.length;i++){
      var pos=baseSlots[i],stars=initialStars(info,i);
      var p=rb_dynasty_make_player(team,pos,stars,0,year);
      developOpeningAthlete(p,stars);
      if(rows)applyCommunityPlayer(p,rows[i]);
      p.nil=rb_nil_market_value_for_player(p);
      rb_dynasty_seed_past(p,year);
      roster.push(p);
    }
    return roster;
  }

  root.rb_dynasty_generate_roster=function(master,team,year) {
    if(root.global&&root.global.rbCollegeExhibition&&Number(year)===1){
      var exhibition=exhibitionRoster(master,team);
      if(exhibition)return exhibition.players;
    }
    var existing=rb_dynasty_from_team(team);
    if(existing)return existing;
    var roster=openingRoster(master,team,year,Number(year)===1);
    ds_map_set(team,'rb_dynasty_initial_size',roster.length);
    rb_dynasty_save_roster(team,roster,year);
    return roster;
  };

  // Use the same generated opening athletes for the selector and match.
  // One cached roster per UID per session, separate from dynasty JSON.
  function exhibitionRoster(master,team){
    if(!team||team===-4||!ds_exists(team,1))return null;
    communityRowsFor(team);
    var uid=Number(ds_map_find_value(team,'uid'));
    if(!exhibitionRosterCache.has(uid)){
      var players=openingRoster(master,team,1,true);
      exhibitionRosterCache.set(uid,{players:players,
        offense:rb_dynasty_strength(players,'offense'),
        defense:rb_dynasty_strength(players,'defense')});
    }
    return exhibitionRosterCache.get(uid);
  }
  root.RBC27CommunityRosters.exhibitionRating=function(master,team,side){
    var entry=exhibitionRoster(master,team);
    // Native star drawing accepts 0-10, where one point is half a star.
    return entry?clamp(Math.round(entry[side]),0,10):null;
  };
  // Native obj_button_team DrawGUIEnd reads these cached instance fields.
  root.RBC27CommunityRosters.updateExhibitionCard=function(inst,other){
    if(!inst||!root.global||!(root.global.rbCollegeExhibition||root.global.gmlexhibition))return false;
    var uid=Number(inst.gmluid);
    if(!Number.isInteger(uid)||uid<32)return false;
    if(inst.rbCommunityRatingUid===uid&&
       inst.rbCommunityRatingRevision===exhibitionRevision)return true;
    try{
      var master=yyInst(inst,other,YYASSET_REF(0x00000062));
      if(!master||master===-4)return false;
      var team=gml_Script_s_get_team_by_id(master,master,uid);
      if(team==null||team===-4||!ds_exists(team,1)||
         Number(ds_map_find_value(team,'uid'))!==uid)return false;
      var data=exhibitionRoster(master,team);
      if(!data)return false;
      inst.gmloffense=clamp(Math.round(data.offense),0,10);
      inst.gmldefense=clamp(Math.round(data.defense),0,10);
      inst.rbCommunityRatingUid=uid;
      inst.rbCommunityRatingRevision=exhibitionRevision;
      return true;
    }catch(e){return false;}
  };
  // Shared by offline and online native exhibition. Reuse the same lists
  // and native player maps where possible; never save exhibition to dynasty.
  function fillExhibitionList(inst,other,team,list){
    if(list==null||list===-4||list===-1||!ds_exists(list,2))return;
    var uid=Number(ds_map_find_value(team,'uid'));
    if(!team||team===-4||!ds_exists(team,1))return;
    // Only live online matches can request a max-rated roster. Include the
    // mode in the cache guard so a later normal match restores real ratings.
    var even=!!(root.RBC27H2HGameplay&&root.RBC27H2HGameplay.evenTeams);
    var first=ds_list_size(list)>0?ds_list_find_value(list,0):null;
    if(ds_list_size(list)===ACTIVE&&first!=null&&ds_exists(first,1)&&
      Number(ds_map_find_value(first,'rb_community_exhibition_uid'))===uid&&
      !!Number(ds_map_find_value(first,'rb_h2h_even_roster'))===even)return;
    var master;
    try{master=yyInst(inst,other,YYASSET_REF(0x00000062));}catch(e){}
    var cached=exhibitionRoster(master||inst,team);
    if(!cached)return;
    var desired=cached.players,previous=[],used=[],made=[],created=[];
    for(var i=0;i<ds_list_size(list);i++){
      var native=ds_list_find_value(list,i);
      if(native!=null&&native!==-4&&ds_exists(native,1))previous.push(native);
    }
    try{
      desired.forEach(function(p){
        var pos=posNative(p.pos),native=null;
        for(var j=0;j<previous.length;j++){
          if(used.indexOf(j)<0&&Number(ds_map_find_value(previous[j],'position'))===pos){
            native=previous[j];used.push(j);break;
          }
        }
        if(native===null){
          native=gml_Script_s_create_player(inst,other,pos,p.age,1,8);
          if(native==null||native===-4||!ds_exists(native,1))throw Error('Could not create exhibition player');
          created.push(native);
        }
        made.push(native);
      });
    }catch(e){
      created.forEach(function(p){try{ds_map_destroy(p);}catch(_){}});
      console.error('[RBC27 roster] Exhibition allocation failed',e);return;
    }
    desired.forEach(function(p,i){
      var native=made[i],names=communityNames(p);
      ds_map_set(native,'fname',names.first);ds_map_set(native,'lname',names.last);
      ds_map_set(native,'position',posNative(p.pos));ds_map_set(native,'rb_depth_pos',p.pos);
      ds_map_set(native,'age',p.age);ds_map_set(native,'skin',clamp(p.skin,0,2));
      ds_map_set(native,'face_x',Number(p.face_x)||0);ds_map_set(native,'face_y',Number(p.face_y)||0);
      ds_map_set(native,'condition',100);ds_map_set(native,'backup',false);
      ds_map_set(native,'rb_reserve',0);ds_map_set(native,'rb_nil_stars',even?5:p.stars);
      ds_map_set(native,'rb_roster_star_tier',even?5:(p.rb_talent_tier||p.stars));
      ds_map_set(native,'rb_h2h_even_roster',even?1:0);
      ds_map_set(native,'rb_year1_real_roster',p.rb_community_roster?1:0);
      ds_map_set(native,'rb_community_exhibition_uid',uid);
      ['speed','strength','skill','stamina'].forEach(function(k){
        var suffix=k.charAt(0).toUpperCase()+k.slice(1),current=even?10:(Number(p['rb'+suffix])||1);
        ds_map_set(native,k,current);
        ds_map_set(native,'max_'+k,even?10:Math.max(current,Number(p['rbMax'+suffix])||10));
      });
    });
    ds_list_clear(list);made.forEach(function(p){ds_list_add(list,p);});
    previous.forEach(function(p,i){if(used.indexOf(i)<0)try{ds_map_destroy(p);}catch(_){}});
  }
  if(typeof root.rb_college_exh_rosters==='function'){
    var originalCommunityExhibition=root.rb_college_exh_rosters;
    root.rb_college_exh_rosters=function(inst,other,away,home){
      var result=originalCommunityExhibition.apply(this,arguments),g=root.global;
      if(g){
        fillExhibitionList(inst,other,away,g.gmlexh_roster_p0);
        fillExhibitionList(inst,other,home,g.gmlexh_roster_p1);
      }
      return result;
    };
  }

  function repairStuckFirstNames(roster) {
    if(!Array.isArray(roster)||roster.length<10)return false;
    var counts=Object.create(null),most='',max=0;
    roster.forEach(function(p){
      var name=String(p&&p.name||'').trim(),first=name.split(/\s+/)[0];
      if(!first)return;
      counts[first]=(counts[first]||0)+1;
      if(counts[first]>max){max=counts[first];most=first;}
    });
    // Only migrate clearly broken rosters, not ordinary repeated names.
    if(max<Math.max(8,Math.ceil(roster.length*0.40)))return false;
    var used=Object.create(null),changed=false;
    roster.forEach(function(p){
      var first=String(p&&p.name||'').trim().split(/\s+/)[0];
      if(first&&first!==most)used[first]=true;
    });
    roster.forEach(function(p){
      var original=String(p&&p.name||'').trim();
      if(!p||original.split(/\s+/)[0]!==most)return;
      var surname=original.replace(/^\S+\s*/, '').trim()||'Williams';
      var pick;
      for(var i=0;i<25;i++) {
        pick=proceduralFirstNames[Math.floor(Math.random()*proceduralFirstNames.length)];
        if(!used[pick])break;
      }
      used[pick]=true;
      p.name=pick+' '+surname;changed=true;
    });
    return changed;
  }
  root.rb_dynasty_from_team=function(team){
    if(!team||!ds_exists(team,1)||!ds_map_exists(team,'rb_dynasty_roster'))return null;
    try{
      var a=JSON.parse(String(ds_map_find_value(team,'rb_dynasty_roster')));
      if(!Array.isArray(a)||a.length>CAP)return null;
      // Existing saves retain their four abilities; only stored stars update.
      var ratingChanged=false;
      a.forEach(function(p){
        if(!p)return;
        var actual=starsFromFour(p,['rbSpeed','rbStrength','rbSkill','rbStamina']);
        var potential=potentialFromSkills(p);
        if(actual!=null&&Number(p.stars)!==actual){
          p.stars=actual;ratingChanged=true;
        }
        if(potential!=null&&Number(p.potential)!==potential){
          p.potential=potential;ratingChanged=true;
        }
      });
      // Repair existing dynasty JSON too; a new random-name generator alone
      // would otherwise leave previously generated Victor-only teams broken.
      if(repairStuckFirstNames(a)||ratingChanged)
        ds_map_set(team,'rb_dynasty_roster',JSON.stringify(a));
      return a;
    }catch(e){return null;}
  };
  // Every unit contains exactly eleven slots. An absent, injured, benched,
  // reserve or redshirted player leaves a ZERO in their position's slot.
  // Specialists (K/P) never contribute to either unit.
  var UNIT_SLOTS={
    offense:{QB:1,RB:1,WR:3,TE:1,OL:5},
    defense:{DL:4,OLB:2,MLB:1,DB:2,S:2}
  };
  function unitTotals(side) {
    var slots=UNIT_SLOTS[side],used={};
    if(!slots)return null;
    Object.keys(slots).forEach(function(role){used[role]=0;});
    return {slots:slots,used:used,sum:0};
  }
  function addUnitPlayer(total,role,rating) {
    if(!total||!Object.prototype.hasOwnProperty.call(total.slots,role)||
       total.used[role]>=total.slots[role])return;
    if(!Number.isFinite(Number(rating)))return;
    total.sum+=clamp(rating,0,10);
    total.used[role]++;
  }
  root.rb_dynasty_strength=function(roster,side){
    if(!Array.isArray(roster))return null;
    var total=unitTotals(side);
    if(!total)return null;
    roster.forEach(function(p){
      if(!p||p.rb_reserve||p.backup||p.benched||p.rb_benched||
         p.redshirt||Number(p.injuredWeeks)>0)return;
      var stars=Number(p.stars);
      if(!Number.isFinite(stars)||stars<=0)return;
      addUnitPlayer(total,p.pos,stars*2);
    });
    return clamp(total.sum/11,0,10);
  };
  // FCS recruiting stars are deliberately NOT gameplay stars. In an FCS
  // matchup a program's history, prestige, current record and roster form
  // determine the strength of its players for that one game only.
  function teamRecord(team) {
    var pairs=[['wins','losses'],['wins_all','losses_all'],
      ['wins_total','losses_total'],['wins_cnf','losses_cnf']];
    for(var i=0;i<pairs.length;i++) {
      var w=Number(ds_map_find_value(team,pairs[i][0]));
      var l=Number(ds_map_find_value(team,pairs[i][1]));
      if(Number.isFinite(w)&&Number.isFinite(l)&&w>=0&&l>=0)
        return {wins:w,losses:l};
    }
    return {wins:0,losses:0};
  }
  function fcsSuccess(master,team,info) {
    var year=Number(master&&master.gmlyear)||1;
    var baseline=clamp((5-info.tier)/4,0,1);
    var prior=Number(ds_map_find_value(team,'rb_fcs_past_success'));
    if(!Number.isFinite(prior))prior=baseline;
    var previousYear=Number(ds_map_find_value(team,'rb_fcs_snapshot_year'));
    if(previousYear&&previousYear!==year) {
      var prevW=Number(ds_map_find_value(team,'rb_fcs_snapshot_wins'))||0;
      var prevL=Number(ds_map_find_value(team,'rb_fcs_snapshot_losses'))||0;
      if(prevW+prevL>=3)
        prior=clamp(prior*0.35+(prevW/(prevW+prevL))*0.65,0,1);
      ds_map_set(team,'rb_fcs_past_success',prior);
    }
    var record=teamRecord(team),games=record.wins+record.losses;
    ds_map_set(team,'rb_fcs_snapshot_year',year);
    // Keep the last valid result for the next season, without storing any
    // inflated attributes in either team's actual roster.
    if(games>=1) {
      ds_map_set(team,'rb_fcs_snapshot_wins',record.wins);
      ds_map_set(team,'rb_fcs_snapshot_losses',record.losses);
    }
    var season=0.5;
    if(games>0)season+=Math.min(1,games/7)*(record.wins/games-0.5);
    return {past:prior,current:season};
  }
  function fcsRawStars(team,side) {
    var roster=rb_dynasty_from_team(team);
    var rating=rb_dynasty_strength(roster,side);
    if(rating!=null)return clamp(rating/2,.5,5);
    return 1;
  }
  function fcsMatchStars(master,team,opponent,side) {
    if(!isFCSTeam(team))return null;
    var info=prestigeTier(master,team),success=fcsSuccess(master,team,info);
    var prestige=clamp((info.p-20)/80,0,1);
    var roster=clamp((fcsRawStars(team,side)-0.5)/4.5,0,1);
    var score=0.30*prestige+0.24*success.past+
      0.30*success.current+0.16*roster;
    if(!isFCSTeam(opponent)) {
      // No four-star FCS teams against FBS, even on Extreme or in later
      // seasons with developed players: 0.5 to 1.5 effective stars.
      return clamp(Math.round((0.5+score)*2)/2,0.5,1.5);
    }
    // A recent powerhouse is around four stars against another FCS team;
    // rebuilding FCS teams stay around two stars or lower.
    return clamp(Math.round((1.35+3.1*score)*2)/2,1,4.5);
  }
  root.RBFcsMatchup={
    isFCS:isFCSTeam,
    rawStars:fcsRawStars,
    stars:fcsMatchStars
  };
  function fcsOpponentInGame(inst,other,team) {
    var cont;
    try{cont=yyInst(inst,other,YYASSET_REF(0x00000069));}catch(e){}
    if(!cont||!cont.gmlteam||!team)return null;
    var uid=Number(ds_map_find_value(team,'uid'));
    for(var i=0;i<2;i++) {
      var current=cont.gmlteam[i];
      if(current&&Number(ds_map_find_value(current,'uid'))===uid)
        return cont.gmlteam[1-i]||null;
    }
    return null;
  }
  // Native player cards draw a 0-10 half-star rating. Use the same
  // four-bar calculation as league JSON and keep native non-college behavior.
  function rebindRatingScript(oldFn,newFn){
    var table=root.JSON_game&&root.JSON_game.Scripts;
    if(Array.isArray(table))for(var i=0;i<table.length;i++)
      if(table[i]===oldFn)table[i]=newFn;
  }
  var nativePlayerRating=root.gml_Script_s_get_player_rating;
  if(typeof nativePlayerRating==='function'){
    root.gml_Script_s_get_player_rating=function(inst,other,p){
      var master;
      try{master=yyInst(inst,other,YYASSET_REF(0x00000062));}catch(e){}
      if((master&&master.gmlco_mode||root.global&&root.global.rbCollegeExhibition)&&
         p!=null&&p!==-4&&ds_exists(p,1)){
        var values=['speed','strength','skill','stamina'].map(function(k){
          return Number(ds_map_find_value(p,k));
        });
        if(values.every(function(v){return Number.isFinite(v)&&v>=1&&v<=10;}))
          return clamp(Math.ceil(values.reduce(function(sum,v){return sum+v;},0)/4),1,10);
      }
      return nativePlayerRating.apply(this,arguments);
    };
    rebindRatingScript(nativePlayerRating,root.gml_Script_s_get_player_rating);
  }
  // Unlike the old rating code, coaching does not count as half a player.
  root.rb_team_native_unit_rating=function(inst,other,roster,side){
    if(!roster||!ds_exists(roster,2))return null;
    var total=unitTotals(side);
    if(!total)return null;
    var nativeRoles={1:'QB',2:'RB',3:'TE',4:'WR',5:'OL',
      6:'DL',7:'OLB',8:'DB',9:'S'};
    for(var i=0;i<ds_list_size(roster);i++) {
      var p=ds_list_find_value(roster,i);
      if(!p||!ds_exists(p,1))continue;
      var pos=Number(ds_map_find_value(p,'position'));
      var role=String(ds_map_find_value(p,'rb_depth_pos')||nativeRoles[pos]||'');
      // A vacant, benched, redshirted, injured or reserve slot is zero.
      // Do not pull a specialist or an inactive substitute into the eleven.
      if(ds_map_find_value(p,'backup') || ds_map_find_value(p,'rb_reserve') ||
         ds_map_find_value(p,'rb_benched') || ds_map_find_value(p,'redshirt') ||
         Number(ds_map_find_value(p,'injuredWeeks'))>0 ||
         !(Number(ds_map_find_value(p,'condition'))>0) ||
         gml_Script_s_player_benched(inst,other,p))continue;
      addUnitPlayer(total,role,gml_Script_s_get_player_rating(inst,other,p));
    }
    return clamp(total.sum/11,0,10);
  };
  // Gameplay and team cards both take team strength from the players,
  // not the Extreme-mode blanket ten stars or reputation boosts.
  ['offense','defense'].forEach(function(side){
    var key='gml_Script_s_get_team_'+side,previous=root[key];
    root[key]=function(inst,other,team,extra){
      var master;
      try{master=yyInst(inst,other,YYASSET_REF(0x00000062));}catch(e){}
      if(root.global&&(root.global.gmlexhibition||root.global.rbCollegeExhibition)){
        var exhibitionRating=root.RBC27CommunityRosters.exhibitionRating(master||inst,team,side);
        if(exhibitionRating!=null)return exhibitionRating;
        return previous.apply(this,arguments);
      }
      if(!master||!master.gmlco_mode)return previous.apply(this,arguments);
      // Team ratings always come from eligible roster members, never
      // opponent-dependent FCS scaling, coaching or prestige.
      if(Number(ds_map_find_value(team,'uid'))===Number(master.gmlmyteam_id)){
        var rating=rb_team_native_unit_rating(inst,other,master.gmlroster,side);
        if(rating!=null){ds_map_set(team,side,rating);return rating;}
      }
      var roster=rb_dynasty_from_team(team);
      if(!roster)roster=rb_dynasty_generate_roster(master,team,
        Number(master.gmlyear)||1);
      var rating=rb_dynasty_strength(roster,side);
      if(rating!=null){ds_map_set(team,side,rating);return rating;}
      return previous.apply(this,arguments);
    };
    rebindRatingScript(previous,root[key]);
    // Native selection cards use the "reputation boost" variant of the
    // getter; bypass that boost so their stars match the in-game roster.
    var boosted='gml_Script_s_get_team_'+side+'_with_reputation_boost';
    var nativeBoosted=root[boosted];
    if(typeof nativeBoosted==='function'){
      root[boosted]=function(inst,other,team){
        var master;
        try{master=yyInst(inst,other,YYASSET_REF(0x00000062));}catch(e){}
        if(master&&master.gmlco_mode||root.global&&
           (root.global.gmlexhibition||root.global.rbCollegeExhibition))
          return root[key].apply(this,arguments);
        return nativeBoosted.apply(this,arguments);
      };
      rebindRatingScript(nativeBoosted,root[boosted]);
    }
    var exhibitionKey=key+'_exh',nativeExhibition=root[exhibitionKey];
    if(typeof nativeExhibition==='function'){
      root[exhibitionKey]=function(inst,other,team,list){
        if(root.global&&(root.global.rbCollegeExhibition||root.global.gmlexhibition)){
          if(list!=null&&list!==-4&&list!==-1&&ds_exists(list,2)&&ds_list_size(list)>0){
            var actual=rb_team_native_unit_rating(inst,other,list,side);
            if(actual!=null)return clamp(Math.round(actual),0,10);
          }
          var master;
          try{master=yyInst(inst,other,YYASSET_REF(0x00000062));}catch(e){}
          var preview=root.RBC27CommunityRosters.exhibitionRating(master||inst,team,side);
          if(preview!=null)return preview;
        }
        return nativeExhibition.apply(this,arguments);
      };
      rebindRatingScript(nativeExhibition,root[exhibitionKey]);
    }
  });
  // Prevent generated abilities from being orphaned: actual player maps
  // power native QB throw strength/accuracy, speed, catches and tackling.
  root.rb_year1_seed_human=function(master){
    if(!master||Number(master.gmlyear)!==1||!master.gmlco_mode||!master.gmlroster)return;
    var team=gml_Script_s_get_team_by_id(master,master,master.gmlmyteam_id);
    if(!team||!ds_exists(team,1)||ds_map_exists(team,'rb_year1_native_seeded'))return;
    var desired=rb_dynasty_from_team(team)||rb_dynasty_generate_roster(master,team,1);
    if(!desired||!desired.length)return;
    var previous=[],used=[],made=[];
    for(var i=0;i<ds_list_size(master.gmlroster);i++){
      var p=ds_list_find_value(master.gmlroster,i);
      if(p&&ds_exists(p,1))previous.push(p);
    }
    for(var j=0;j<desired.length&&j<CAP;j++) {
      var data=desired[j],pos=posNative(data.pos),native=null;
      for(var i=0;i<previous.length;i++){
        if(used.indexOf(i)<0 && Number(ds_map_find_value(previous[i],'position'))===pos){
          native=previous[i];used.push(i);break;
        }
      }
      if(!native)native=gml_Script_s_create_player(master,master,pos,data.age,1,8);
      var full=communityNames(data);
      ds_map_set(native,'fname',full.first);ds_map_set(native,'lname',full.last);
      ds_map_set(native,'position',pos);ds_map_set(native,'rb_depth_pos',data.pos);
      ds_map_set(native,'age',data.age);ds_map_set(native,'rb_nil_stars',data.rb_talent_tier||data.stars);
      if(data.rb_talent_tier)ds_map_set(native,'rb_roster_star_tier',data.rb_talent_tier);
      ds_map_set(native,'rb_dynasty_id',String(data.id));
      ds_map_set(native,'signed_year',1);ds_map_set(native,'rb_year1_real_roster',data.rb_community_roster?1:0);
      ds_map_set(native,'condition',100);ds_map_set(native,'rb_reserve',data.rb_reserve?1:0);
      rb_nil_set_recruit_ability(native,data.stars);
      rb_year1_apply_ea_style(native,data);
      ['speed','strength','skill','stamina'].forEach(function(k){
        var suffix=k.charAt(0).toUpperCase()+k.slice(1);
        if(Number.isFinite(Number(data['rb'+suffix])))ds_map_set(native,k,data['rb'+suffix]);
        var current=Number(ds_map_find_value(native,k))||1;
        var maximum=Number(data['rbMax'+suffix]);
        ds_map_set(native,'max_'+k,Math.max(current,
          Number.isFinite(maximum)&&maximum>0?maximum:10));
      });
      ds_map_set(native,'rb_native_rating_source',data.rb_community_roster?'community_csv':'procedural_prestige');
      rb_nil_refresh_owned_market_value(native);
      if(typeof rb_gpa_upgrade_existing==='function')rb_gpa_upgrade_existing(native);
      ds_map_set(native,'skin',clamp(data.skin,0,2));
      ds_map_set(native,'face_x',Number(data.face_x)||0);
      ds_map_set(native,'face_y',Number(data.face_y)||0);
      made.push(native);
    }
    ds_list_clear(master.gmlroster);
    made.forEach(function(p){ds_list_add(master.gmlroster,p);});
    previous.forEach(function(p,i){
      if(used.indexOf(i)<0)try{ds_map_destroy(p);}catch(e){}
    });
    ds_map_set(team,'rb_year1_native_seeded',1);
    rb_dynasty_normalize_user(master);
    console.info('[RBC27 roster] Procedurally generated '+made.length+
      ' native athletes for '+ds_map_find_value(team,'name'));
  };
  root.rb_dynasty_user_active_count=function(master){
    if(!master||!master.gmlroster)return 0;
    var count=0,year=Number(master.gmlyear)||1;
    for(var i=0;i<ds_list_size(master.gmlroster);i++){
      var p=ds_list_find_value(master.gmlroster,i);
      if(p&&ds_exists(p,1)&&!rb_dynasty_redshirt_this_year(p,year)&&
         !Boolean(ds_map_find_value(p,'rb_reserve')))count++;
    }
    return count;
  };
  root.rb_dynasty_normalize_user=function(master){
    if(!master||!master.gmlroster||!master.gmlco_mode)return;
    var count=0,year=Number(master.gmlyear)||1;
    for(var i=0;i<ds_list_size(master.gmlroster);i++){
      var p=ds_list_find_value(master.gmlroster,i);
      if(!p||!ds_exists(p,1)||rb_dynasty_redshirt_this_year(p,year)||
         Boolean(ds_map_find_value(p,'rb_reserve')))continue;
      if(++count>ACTIVE)ds_map_set(p,'rb_reserve',1);
    }
  };
  root.rb_dynasty_advance_roster=function(master,team,year,roster){
    var result=[];
    (roster||[]).forEach(function(p){
      p.age=(Number(p.age)||18)+1;
      p.stats={};rb_dynasty_player_stats(p);p.injuredWeeks=0;
      if(p.age>=22)return;
      // Gradual growth updates the four on-field skills, not just card stars.
      var fields=['rbSpeed','rbStrength','rbSkill','rbStamina'];
      if(fields.every(function(k){return p[k]!=null;})) {
        var a=fields.map(function(k){return Number(p[k])||1;});
        var caps=fields.map(function(k){
          var cap=Number(p['rbMax'+k.slice(2)]);
          return Math.max(Number(p[k])||1,Number.isFinite(cap)&&cap>0?cap:10);
        });
        var points=Math.random()<0.7?1:0;
        for(var g=0;g<points;g++){
          var options=[];
          for(var j=0;j<4;j++)if(a[j]<caps[j] && (p.rb_talent_tier||p.stars<(p.potential||5)))options.push(j);
          if(options.length)a[options[Math.floor(Math.random()*options.length)]]++;
        }
        fields.forEach(function(k,j){p[k]=a[j];});
        p.stars=starsFromSkills(p);
      }
      result.push(p);
    });
    reserveDepth(result);
    rb_dynasty_save_roster(team,result,year);
    return result;
  };
  // Keep the existing history simulator while giving new defensive
  // positions their old linebacker/secondary statistical categories.
  function legacyStatRole(p) {
    return p==='OLB'||p==='MLB'?'LB':p==='S'?'DB':p==='P'?'K':p;
  }
  // OL are offense-only in the college depth chart. The legacy history and
  // league simulators can assign them defensive totals; remove those from
  // generated box scores, accumulated seasons and previously seeded history.
  function scrubSimulatedOLDefense(p) {
    if(!p || p.pos!=='OL')return;
    [p.stats,p.careerStats,p.lastGame&&p.lastGame.stats].forEach(function(stats){
      if(!stats)return;
      ['tackles','sacks','int'].forEach(function(key){
        if(Object.prototype.hasOwnProperty.call(stats,key))stats[key]=0;
      });
    });
  }
  var oldSeedPast=root.rb_dynasty_seed_past;
  root.rb_dynasty_seed_past=function(p,year) {
    var result;
    if(!p||p.pos===legacyStatRole(p&&p.pos))
      result=oldSeedPast.apply(this,arguments);
    else {
      var actual=p.pos;p.pos=legacyStatRole(actual);
      try{result=oldSeedPast.call(this,p,year);}
      finally{p.pos=actual;}
    }
    scrubSimulatedOLDefense(p);
    return result;
  };
  var oldSimulatedStats=root.rb_league_simulated_stats;
  root.rb_league_simulated_stats=function(p,master){
    var result;
    if(!p||p.pos===legacyStatRole(p&&p.pos))
      result=oldSimulatedStats.apply(this,arguments);
    else {
      var actual=p.pos;p.pos=legacyStatRole(actual);
      try{result=oldSimulatedStats.call(this,p,master);}
      finally{p.pos=actual;}
    }
    scrubSimulatedOLDefense(p);
    if(result&&result!==p)scrubSimulatedOLDefense(result);
    return result;
  };
  // The original weekly simulation raised card stars without changing the
  // speed/strength/skill/stamina used in games. Progress actual attributes.
  root.rb_dynasty_simulate_week=function(master,year,week) {
    if(!master||!master.gmlteamlist||!master.gmlco_mode||week<1||week>18)return;
    for(var ti=0;ti<ds_list_size(master.gmlteamlist);ti++){
      var team=ds_list_find_value(master.gmlteamlist,ti);
      if(!team||!ds_exists(team,1)||
         Number(ds_map_find_value(team,'uid'))===Number(master.gmlmyteam_id)||
         String(ds_map_find_value(team,'rb_dynasty_sim_stamp'))===year+':'+week)continue;
      var roster=rb_dynasty_from_team(team);if(!roster)continue;
      var fixture=rb_dynasty_week_fixture(master,Number(ds_map_find_value(team,'uid')),week);
      for(var pi=0;pi<roster.length;pi++) {
        var p=rb_dynasty_player_stats(roster[pi]);
        rb_dynasty_seed_past(p,year);
        if(p.injuredWeeks>0){p.injuredWeeks--;continue;}
        p.progress=(Number(p.progress)||0)+0.008+(fixture?0.011:0.005)*(.7+Math.random()*.6);
        if(p.progress>=0.18&&(p.rb_talent_tier||p.stars<(p.potential||5))){
          var fields=['rbSpeed','rbStrength','rbSkill','rbStamina'];
          var caps=fields.map(function(k){
            var cap=Number(p['rbMax'+k.slice(2)]);
            return Math.max(Number(p[k])||1,Number.isFinite(cap)&&cap>0?cap:10);
          });
          var options=fields.filter(function(k,i){return Number(p[k])<caps[i];});
          if(options.length){
            var attr=options[Math.floor(Math.random()*options.length)];
            p[attr]=Math.min(10,(Number(p[attr])||1)+1);
            p.stars=starsFromSkills(p);
          }
          p.progress=Math.max(0,p.progress-.18);
        }
        if(!fixture||p.rb_last_match_stamp===year+':'+week)continue;
        var st=p.stats,career=p.careerStats,star=clamp(p.stars,.5,5);
        var inc={games:1},pos=legacyStatRole(p.pos);
        if(pos==='QB'){
          inc.attempts=Math.round(12+star*5+Math.random()*11);
          inc.complete=Math.round(inc.attempts*(.41+star*.042+Math.random()*.12));
          inc.yards=Math.round(inc.complete*(6+star*.8));
          inc.touchdowns=Math.max(0,Math.round(inc.yards/165+(Math.random()-.5)*2));
          inc.int=Math.random()<.21?1:0;
        }else if(pos==='RB'){
          inc.rush_attempts=Math.round(7+star*2+Math.random()*7);
          inc.rush_yards=Math.round(inc.rush_attempts*(2.4+star*.65+Math.random()*1.4));
          inc.rush_touchdowns=Math.random()<.14+star*.07?1:0;
        }else if(pos==='WR'||pos==='TE'){
          inc.complete=Math.round(1+star*.85+Math.random()*3);
          inc.yards=Math.round(inc.complete*(5+star*1.5+Math.random()*4));
          inc.touchdowns=Math.random()<star*.085?1:0;
        }else if(pos==='LB'||pos==='DB'||pos==='DL'){
          inc.tackles=Math.round(2+star*1.3+Math.random()*4);
          inc.sacks=(pos==='LB'&&Math.random()<star*.09)?1:0;
          inc.int=Math.random()<star*.025?1:0;
        }else if(pos==='OL')inc.tackles=0;
        else if(pos==='K'){
          inc.attempts=Math.random()<.55?1:0;
          inc.complete=inc.attempts&&(Math.random()<.55+star*.06)?1:0;
        }
        Object.keys(inc).forEach(function(k){
          st[k]=(Number(st[k])||0)+inc[k];
          career[k]=(Number(career[k])||0)+inc[k];
        });
        p.lastGame={year:year,week:week,opponentId:fixture.opponentId,
          home:fixture.home,source:'simulated',stats:inc};
        p.rb_last_match_stamp=year+':'+week;
        if(Math.random()<.018+(.0008*(5-star)))
          p.injuredWeeks=1+Math.floor(Math.random()*4);
      }
      roster.forEach(function(p){p.nil=rb_nil_market_value_for_player(p);});
      rb_dynasty_save_roster(team,roster,year);
      ds_map_set(team,'rb_dynasty_sim_stamp',year+':'+week);
    }
  };
  root.rb_dynasty_ai_recruit_class=function(master) {
    if(!master||!master.gmlteamlist||!master.gmlco_mode)return;
    var year=Number(master.gmlyear)||1;
    if(year===1)return;
    for(var i=0;i<ds_list_size(master.gmlteamlist);i++) {
      var team=ds_list_find_value(master.gmlteamlist,i);
      if(!team||!ds_exists(team,1)||
        Number(ds_map_find_value(team,'uid'))===Number(master.gmlmyteam_id)||
        Number(ds_map_find_value(team,'rb_dynasty_last_class'))===year)continue;
      var roster=rb_dynasty_from_team(team)||rb_dynasty_generate_roster(master,team,year);
      roster=roster.slice(0,CAP);
      var count=Math.min(CAP-roster.length,4+Math.floor(Math.random()*5));
      var budget=rb_nil_budget_for_team(master,team);
      var info=prestigeTier(master,team),hasFive=roster.some(function(p){return p.stars>=5;});
      for(var j=0;j<count;j++){
        // Positional needs without replacing or cutting existing scholarships.
        var positions=baseSlots.filter(function(p){return p!=='K'||Math.random()<0.12;});
        positions.sort(function(a,b) {
          var x=roster.filter(function(p){return p.pos===a;}).length;
          var y=roster.filter(function(p){return p.pos===b;}).length;
          return x-y;
        });
        var pos=positions[Math.floor(Math.random()*Math.min(4,positions.length))];
        var purchase=rb_dynasty_select_purchase(info.level,info.p,budget,pos,hasFive);
        // FCS schools recruit half-star prospects regardless of prestige.
        // Program performance boosts FCS-only match play, never the signing.
        if(info.fcs)purchase={stars:0.5,cost:0};
        var p=rb_dynasty_make_player(team,pos,purchase.stars,purchase.cost,year);
        if(pos==='QB')tuneGeneratedQB(p,info);
        p.age=18;rb_dynasty_seed_past(p,year);
        roster.push(p);budget=Math.max(0,budget-purchase.cost);
        if(p.stars>=5)hasFive=true;
      }
      reserveDepth(roster);
      roster.sort(function(a,b){
        return baseSlots.indexOf(a.pos)-baseSlots.indexOf(b.pos)||b.stars-a.stars;
      });
      rb_dynasty_save_roster(team,roster,year);
      ds_map_set(team,'rb_dynasty_last_class',year);
    }
  };
  var originalMarket=root.rb_nil_market_value_for_player;
  root.rb_nil_market_value_for_player=function(p){
    if(!p)return 0;
    if(p.pos==='OLB'||p.pos==='MLB'||p.pos==='S'||p.pos==='P')return rb_nil_market_value(
      p.pos==='S'?'DB':p.pos==='P'?'K':'LB',rb_league_field(p,'speed',0),
      rb_league_field(p,'strength',0),rb_league_field(p,'skill',0),
      rb_league_field(p,'stamina',0));
    return originalMarket.apply(this,arguments);
  };
  root.rb_dynasty_ui_human_players=function(master,team,roster) {
    if(Number(ds_map_find_value(team,'uid'))!==Number(master.gmlmyteam_id)||
       !master.gmlroster)return roster;
    var actual=[];
    for(var i=0;i<ds_list_size(master.gmlroster);i++){
      var p=ds_list_find_value(master.gmlroster,i);
      if(!p||!ds_exists(p,1))continue;
      var native=Number(ds_map_find_value(p,'position'));
      var role=String(ds_map_find_value(p,'rb_depth_pos')||({
        1:'QB',2:'RB',3:'TE',4:'WR',5:'OL',6:'DL',7:'OLB',8:'DB',9:'S',10:'K',11:'K'
      })[native]||'ATH');
      var rating=Number(gml_Script_s_get_player_rating(master,master,p));
      var first=String(ds_map_find_value(p,'fname')||'').trim();
      var last=String(ds_map_find_value(p,'lname')||'').trim();
      actual.push({id:'human-'+i,name:(first+' '+last).trim()||'Player',pos:role,
        stars:clamp(rating/2,.5,5),age:Number(ds_map_find_value(p,'age'))||18,
        nil:Number(ds_map_find_value(p,'rc_cost'))||0,playable:!ds_map_find_value(p,'rb_reserve'),
        skin:ds_map_find_value(p,'skin'),face_x:ds_map_find_value(p,'face_x'),
        face_y:ds_map_find_value(p,'face_y')});
    }
    if(!actual.length)return roster;
    // The controlled school's saved native list is canonical; do not append
    // stale Year 1 JSON graduates or invent ghost players on later seasons.
    return actual.slice(0,CAP);
  };
  // Match controller uses these same native maps for defenders and the CPU QB.
  root.rb_dynasty_match_opponent_roster=function(cont,other) {
    if(rbDynastyLastMatchController&&rbDynastyLastMatchController!==cont)
      rb_dynasty_match_dispose(rbDynastyLastMatchController);
    rbDynastyLastMatchController=cont;
    var master=yyInst(cont,other,YYASSET_REF(0x00000062));
    if(!master||!master.gmlco_mode||global.gmlexhibition)return -4;
    if(cont.rbDynastyCpuList!=null&&ds_exists(cont.rbDynastyCpuList,2))
      return cont.rbDynastyCpuList;
    var opp=Number(cont.gmlhuman_team)===0?1:0;
    var team=cont.gmlteam&&cont.gmlteam[opp];
    if(!team||!ds_exists(team,1))return -4;
    var players=rb_dynasty_from_team(team)||rb_dynasty_generate_roster(master,team,master.gmlyear);
    if(!players||!players.length)return -4;
    var list=ds_list_create(),owned=[],count=0;
    try {
      for(var i=0;i<players.length&&count<ACTIVE;i++) {
        var p=players[i];
        if(!p||p.rb_reserve||p.redshirt||Number(p.injuredWeeks)>0)continue;
        var names=communityNames(p),pos=posNative(p.pos);
        var age=clamp(p.age,18,22);
        var map=gml_Script_s_create_player(cont,other,pos,age,1,8);
        if(!map||map===-4)continue;
        owned.push(map);count++;
        ds_map_set(map,'fname',names.first);ds_map_set(map,'lname',names.last);
        ds_map_set(map,'position',pos);ds_map_set(map,'rb_depth_pos',p.pos);
        ds_map_set(map,'age',age);
        ['face_x','face_y','skin'].forEach(function(k){
          ds_map_set(map,k,rb_league_feature(p,k));});
        ds_map_set(map,'face_set',0);ds_map_set(map,'condition',100);
        ds_map_set(map,'resting',false);
        ds_map_set(map,'rb_dynasty_cpu_match',1);
        ds_map_set(map,'rb_dynasty_id',String(p.id));
        ds_map_set(map,'rb_nil_stars',Number(p.rb_talent_tier||p.stars)||1);
        if(p.rb_talent_tier)ds_map_set(map,'rb_roster_star_tier',p.rb_talent_tier);
        ds_map_set(map,'rc_cost',Math.max(0,Math.round(Number(p.nil)||0)));
        ['speed','strength','skill','stamina'].forEach(function(k){
          var v=rb_league_field(p,k,0);
          var suffix=k.charAt(0).toUpperCase()+k.slice(1);
          var potential=Number(p['rbMax'+suffix]);
          ds_map_set(map,k,v);ds_map_set(map,'max_'+k,
            Math.max(v,Number.isFinite(potential)&&potential>0?potential:10));
        });
        rb_nil_refresh_owned_market_value(map);
        ds_list_add(list,map);
      }
    }catch(e) {
      owned.forEach(function(p){try{ds_map_destroy(p);}catch(_){}});
      try{ds_list_destroy(list);}catch(_){}
      console.error('[RBC27 roster] CPU native roster error',e);
      return -4;
    }
    if(!owned.length){try{ds_list_destroy(list);}catch(_){}return -4;}
    cont.rbDynastyCpuList=list;cont.rbDynastyCpuMaps=owned;
    return list;
  };
  // A defender's natural position is fixed independently of coverage play.
  // 5/6 OLB outside; 10 MLB center; 7/8 corners; 9/11 the two roster safeties.
  if(root.RBDefense){
    var fallbackDefender=root.RBDefense.defensiveStarMap;
    root.RBDefense.defensiveStarMap=function(p,cont,roster){
      if(!p||p.gmloffense||!cont||Number(cont.gmlstate)!==2||
         Number(cont.gmldown)>4||!roster||roster===-4)
        return -4;
      var slot=Number(p.gmlinum),role=null,rank=1;
      if(slot>=1&&slot<=4){role='DL';rank=slot;}
      else if(slot===5||slot===6){role='OLB';rank=slot-4;}
      else if(slot===10){role='MLB';}
      else if(slot===7||slot===8){role='DB';rank=slot-6;}
      else if(slot===9){role='S';rank=1;}
      else if(slot===11){role='S';rank=2;}
      if(role) {
        var map=rosterRoleLookup(p,cont,roster,role,rank);
        if(map!==-4)return map;
      }
      return fallbackDefender.call(this,p,cont,roster);
    };
  }
  var oldPosition=root.gml_Script_s_set_position_defense;
  root.gml_Script_s_set_position_defense=function(inst,other){
    var result=oldPosition.apply(this,arguments);
    var master,cont;
    try {
      master=yyInst(inst,other,YYASSET_REF(0x00000062));
      cont=yyInst(inst,other,YYASSET_REF(0x00000069));
    }catch(e){return result;}
    if(!master||!master.gmlco_mode||!cont||!inst)return result;
    var scrim=Number(cont.gmlx_scrim),mid=Number(cont.gmly_scrim);
    if(!Number.isFinite(scrim)||!Number.isFinite(mid))return result;
    var facing=Number(inst.gmlfacing)||1,slot=Number(inst.gmlinum);
    if(slot===5||slot===6) {
      inst.gmlposition=7;
      inst.x=scrim-55*facing;
      inst.y=clamp(mid+(slot===5?-54:54),35,565);
    }else if(slot===10) {
      inst.gmlposition=7;inst.x=scrim-76*facing;inst.y=mid;
    }else if(slot===11||slot===9) {
      inst.gmlposition=9;
      inst.x=scrim-(slot===11?185:110)*facing;
      inst.y=slot===11?mid:clamp(mid-75,35,565);
    }else if(slot===7||slot===8) {
      inst.gmlposition=8;
      inst.x=scrim-55*facing;
      inst.y=clamp(mid+(slot===7?-120:slot===8?120:0),35,565);
    }
    return result;
  };
  // New recruits carry the secondary position from prospect to native roster.
  var oldDraft=root.gml_Script_s_create_draftlist;
  // Apply the count change before wrapping the original native function,
  // preserving position specialization in the recruiting-hours wrapper.
  try{
    var draftSource=Function.prototype.toString.call(oldDraft);
    if(draftSource.split("? 100 : 50").length===2){
      oldDraft=root.Function("return ("+draftSource.replace("? 100 : 50","? 40 : 50")+");")();
      root.RBC27NativeCollegeDraft40=true;
    }
  }catch(e){console.warn("[RBC27 roster] Native 40-recruit patch unavailable",e);}
  root.gml_Script_s_create_draftlist=function(inst,other) {
    var result=oldDraft.apply(this,arguments),master;
    try{master=yyInst(inst,other,YYASSET_REF(0x00000062));}catch(e){}
    if(master&&master.gmlco_mode&&master.gmldraftlist){
      for(var i=0;i<ds_list_size(master.gmldraftlist);i++){
        var p=ds_list_find_value(master.gmldraftlist,i);
        if(!p||!ds_exists(p,1)||ds_map_exists(p,'rb_depth_pos'))continue;
        var n=Number(ds_map_find_value(p,'position'));
        if(n===7)ds_map_set(p,'rb_depth_pos',Math.random()<.66?'OLB':'MLB');
        if(n===8||n===9)ds_map_set(p,'rb_depth_pos',Math.random()<.25?'S':'DB');
      }
    }
    return result;
  };
  // Position captions use the saved specialization where a profile map exists.
  [['gml_Script_s_get_string_position',false],
   ['gml_Script_s_get_string_position_full',true]].forEach(function(pair){
    var name=pair[0],previous=root[name];
    if(typeof previous!=='function')return;
    root[name]=function(inst,other,pos){
      var p=inst&&(inst.gmlpmap||inst.gmlplayer_profile),role;
      try{
        if(p&&ds_exists(p,1)&&
          Number(ds_map_find_value(p,'position'))===Number(pos))
          role=String(ds_map_find_value(p,'rb_depth_pos')||'');
      }catch(e){}
      if(role==='OLB'||role==='MLB'||role==='S'||role==='P')
        return pair[1]?({OLB:'Outside Linebacker',MLB:'Middle Linebacker',S:'Safety',P:'Punter'})[role]:role;
      return previous.apply(this,arguments);
    };
  });
  var oldMessage=root.gml_Script_s_create_message;
  root.gml_Script_s_create_message=function(){
    if(arguments[3]==='Only 4 players can be recruited each season.')
      arguments[3]='Only 8 players can be recruited each season.';
    if(arguments[3]==='Recruiting limit reached: 4/4.')
      arguments[3]='Recruiting limit reached: 8/8.';
    return oldMessage.apply(this,arguments);
  };
  // Preserve player profile controller and its redshirt rules.
  root.rb_dynasty_profile_click=function(inst,other){
    var allowed=rb_dynasty_profile_controls_allowed(inst,other);
    if(!allowed){
      rb_pad_destroy_focus(inst,'rbRedshirtFocus');
      rb_pad_destroy_focus(inst,'rbReserveFocus');return;
    }
    var master=yyInst(inst,other,YYASSET_REF(0x00000062)),
        p=inst.gmlpmap,year=Number(master.gmlyear)||1;
    var rs=rb_dynasty_redshirt_this_year(p,year);
    var freshman=Number(ds_map_find_value(p,'age'))===18 &&
      (Number(ds_map_find_value(p,'signed_year'))===year||year===1) &&
      (Number(master.gmlweek)||1)===1 &&
      (Number(ds_map_find_value(p,'season_games'))||0)===0;
    var canRed=freshman&&!Boolean(ds_map_find_value(p,'rb_redshirt_used'))&&!rs;
    rb_pad_sync_focus(inst,'rbRedshirtFocus',86,135,canRed);
    rb_pad_sync_focus(inst,'rbReserveFocus',86,151,!rs);
    var pad=rb_pad_menu();
    var redPad=!!(pad&&canRed&&rb_pad_focused(inst.rbRedshirtFocus)&&
      gamepad_button_check_released(pad.gmlslot,global.gmlgp_select));
    var reservePad=!!(pad&&!rs&&rb_pad_focused(inst.rbReserveFocus)&&
      gamepad_button_check_released(pad.gmlslot,global.gmlgp_select));
    var my=-1;
    if(!redPad&&!reservePad) {
      if(!mouse_check_button_pressed(1))return;
      var mx=device_mouse_x_to_gui(0);my=device_mouse_y_to_gui(0);
      if(mx<38||mx>134||my<128||my>158)return;
    }
    if(redPad)my=135;if(reservePad)my=151;
    if(my<=141) {
      if(canRed){
        ds_map_set(p,'rb_redshirt_year',year);
        ds_map_set(p,'rb_redshirt_used',1);
        ds_map_set(p,'delay_retirement',Math.max(1,Number(ds_map_find_value(p,'delay_retirement'))||0));
        ds_map_set(p,'rb_reserve',0);
        rb_dynasty_normalize_user(master);
        gml_Script_s_savegame(inst,other);
      }
    }else if(my>=145&&!rs) {
      var reserved=Boolean(ds_map_find_value(p,'rb_reserve'));
      if(!reserved)ds_map_set(p,'rb_reserve',1);
      else if(rb_dynasty_user_active_count(master)<ACTIVE)
        ds_map_set(p,'rb_reserve',0);
      gml_Script_s_savegame(inst,other);
    }
  };
  // The native browser's first 20 maps use a different ordering. The
  // saved dynasty roster (24 required roles + up to 6 reserves) is canonical.
  // Reconcile ALL visible cards, including the native position, not just tags.
  function setLeagueCardFromPlayer(inst,other,map,p,uid,year){
    var name=communityNames(p),position=posNative(p.pos);
    ds_map_set(map,'fname',name.first);ds_map_set(map,'lname',name.last);
    ds_map_set(map,'position',position);
    ds_map_set(map,'rb_depth_pos',p.pos);
    ds_map_set(map,'age',clamp(p.age,18,22));
    ds_map_set(map,'rb_dynasty_id',String(p.id||''));
    ds_map_set(map,'face_x',rb_league_feature(p,'face_x'));
    ds_map_set(map,'face_y',rb_league_feature(p,'face_y'));
    ds_map_set(map,'face_set',0);
    ds_map_set(map,'skin',rb_league_feature(p,'skin'));
    ds_map_set(map,'condition',Number(p.injuredWeeks)>0?-Number(p.injuredWeeks):100);
    ds_map_set(map,'injury_week',Number(p.injuredWeeks)>0?Number(year)||1:0);
    ds_map_set(map,'rb_reserve',p.rb_reserve?1:0);
    ds_map_set(map,'redshirt',p.redshirt?1:0);
    ds_map_set(map,'rb_benched',p.benched?1:0);
    ds_map_set(map,'rb_nil_stars',Number(p.stars)||1);
    ds_map_set(map,'rb_roster_star_tier',Number(p.stars)||1);
    ds_map_set(map,'rb_nil_team_uid',uid);
    ds_map_set(map,'rb_hide_recruiting_cost',1);
    ds_map_set(map,'xp_gain',0);ds_map_set(map,'skill_points',0);
    ['speed','strength','skill','stamina'].forEach(function(stat){
      var suffix=stat.charAt(0).toUpperCase()+stat.slice(1);
      var current=Number(p['rb'+suffix]);
      if(!Number.isFinite(current))current=Number(rb_league_field(p,stat,0));
      current=clamp(current,1,10);
      var maximum=Number(p['rbMax'+suffix]);
      ds_map_set(map,stat,current);
      ds_map_set(map,'max_'+stat,Math.max(current,
        Number.isFinite(maximum)&&maximum>0?clamp(maximum,1,10):10));
    });
    rb_dynasty_player_stats(p);
    scrubSimulatedOLDefense(p);
    var last=p.lastGame&&p.lastGame.stats?p.lastGame:null;
    ds_map_set(map,'rb_last_game_opponent_uid',last?last.opponentId:-1);
    ds_map_set(map,'rb_last_game_source',last?String(last.source||'simulated'):'');
    rb_dynasty_stat_keys().forEach(function(stat){
      ds_map_set(map,'stat_'+stat,last?(Number(last.stats[stat])||0):0);
      ds_map_set(map,'season_'+stat,Number(p.stats[stat])||0);
      ds_map_set(map,'career_'+stat,Number(p.careerStats[stat])||0);
    });
    ds_map_set(map,'rc_cost',Math.max(0,Math.round(Number(p.nil)||0)));
    if(typeof rb_gpa_upgrade_existing==='function')rb_gpa_upgrade_existing(map);
  }
  var oldLeaguePrepare=root.rb_native_league_prepare;
  root.rb_native_league_prepare=function(inst,other){
    var list=oldLeaguePrepare.apply(this,arguments),master;
    try{master=yyInst(inst,other,YYASSET_REF(0x00000062));}catch(e){}
    if(!master||!master.gmlco_mode||!list||!ds_exists(list,2))return list;
    var uid=Number(global.rbLeagueViewedTeam);
    if(uid===Number(master.gmlmyteam_id))return list;
    if(master.rbRosterLeagueExpanded===list &&
       Number(master.rbRosterLeagueExpandedUid)===uid)return list;
    var team=gml_Script_s_get_team_by_id(inst,other,uid);
    if(!team||!ds_exists(team,1))return list;
    var players=rb_dynasty_from_team(team);
    if(!players)players=rb_dynasty_generate_roster(master,team,Number(master.gmlyear)||1);
    if(!Array.isArray(players)||!players.length)return list;
    var count=Math.min(CAP,players.length);
    if(!Array.isArray(master.rbNativeLeagueOwned))master.rbNativeLeagueOwned=[];
    for(var i=0;i<count;i++){
      var map=i<ds_list_size(list)?ds_list_find_value(list,i):null;
      if(!map||!ds_exists(map,1)){
        var p=players[i];
        map=gml_Script_s_create_player(inst,other,posNative(p.pos),
          clamp(p.age,18,22),1,8);
        if(!map||!ds_exists(map,1)){
          console.warn('[RBC27 roster] Missing league card for '+uid+' slot '+i);
          continue;
        }
        if(i<ds_list_size(list))ds_list_replace(list,i,map);
        else ds_list_add(list,map);
        master.rbNativeLeagueOwned.push(map);
      }
      setLeagueCardFromPlayer(inst,other,map,players[i],uid,Number(master.gmlyear)||1);
    }
    if(typeof ds_list_delete==='function')
      while(ds_list_size(list)>count)ds_list_delete(list,ds_list_size(list)-1);
    master.rbRosterLeagueExpanded=list;
    master.rbRosterLeagueExpandedUid=uid;
    return list;
  };
  // Three ten-card pages support 28-person rosters, both league and user.
  // Tag opponent league maps on the first render, not only while expanding
  // pages 21-30. The native room builds its first ten cards immediately.
  function hideOpponentLeagueCosts(master,inst){
    if(!master||!master.gmlco_mode||!inst||!inst.rbLeagueView||
       Number(global.rbLeagueViewedTeam)===Number(master.gmlmyteam_id))
      return;
    var list=master.rbNativeLeagueList;
    if(!list||!ds_exists(list,2))return;
    for(var i=0;i<ds_list_size(list);i++){
      var player=ds_list_find_value(list,i);
      if(player&&ds_exists(player,1))
        ds_map_set(player,'rb_hide_recruiting_cost',1);
    }
  }
  function isOpponentLeagueProfile(inst,other,p){
    if(!p||!ds_exists(p,1))return false;
    var master;
    try{master=yyInst(inst,other,YYASSET_REF(0x00000062));}
    catch(_){return false;}
    if(!master||!master.gmlco_mode||
       Number(global.rbLeagueViewedTeam)===Number(master.gmlmyteam_id))
      return false;
    var list=master.rbNativeLeagueList;
    if(!list||!ds_exists(list,2))return false;
    // Compare the actual profile map to league-list entries, not just
    // its cached cost flag: native page 1 can construct the cards first.
    for(var i=0;i<ds_list_size(list);i++)
      if(ds_list_find_value(list,i)===p)return true;
    return false;
  }
  root.rb_dynasty_render_roster_page=function(inst,other) {
    var master=yyInst(inst,other,YYASSET_REF(0x00000062));
    var roster=inst.rbLeagueView?master.rbNativeLeagueList:master.gmlroster;
    if(!roster)return;
    hideOpponentLeagueCosts(master,inst);
    var total=ds_list_size(roster),max=Math.max(1,Math.ceil(total/10));
    var page=clamp(inst.rbRosterPage||1,1,max),first=(page-1)*10;
    inst.rbRosterPage=page;
    if(inst.rbLeagueView)master.rbNativeLeaguePage=page;
    else master.rbRosterPage=page;
    if(inst.rbRosterProfiles)inst.rbRosterProfiles.forEach(function(id){
      var old=yyInst(inst,other,id);if(old)instance_destroy(old);
    });
    inst.rbRosterProfiles=[];
    var size=Math.min(10,Math.max(0,total-first)),cols=Math.min(5,size),
        top=cols,bottom=Math.max(0,size-top);
    var stride=sprite_get_width(YYASSET_REF(0x010000ac))+8;
    var py=Math.round(g_pBuiltIn.room_height*.49)-(size>cols?44:0);
    for(var i=0;i<size;i++){
      var row=i<cols?0:1,n=row===0?top:bottom,slot=row===0?i:i-cols;
      var px=g_pBuiltIn.room_width*.5-((n-1)*stride*.5)+slot*stride;
      var profile=instance_create_layer(0,0,'Instances',YYASSET_REF(0x00000032));
      inst.rbRosterProfiles.push(profile);
      inst.gmlroster_profile=__yy_gml_array_check(inst.gmlroster_profile,917944806);
      inst.gmlroster_profile[__yy_gml_array_check_index_set(i)]=profile;
      var item=yyInst(inst,other,profile);
      item.gmlpmap=ds_list_find_value(roster,first+i);
      item.gmlonHoldAction=inst.rbLeagueView?-1:kgml_Script_btn_click_Profile_Cut;
      gml_Script_s_set_up_uniform_profile(item,inst,inst.rbRosterUniform);
      item.x=px-stride*.5;
      item.y=py+row*88-item.sprite_height*.5;
    }
  };
  root.gml_Object_obj_roster_Step_0=function(inst,other) {
    if(!inst.rbLeagueView){
      if(rb_dynasty_click_league_button(inst,other))return;
    }else rb_pad_destroy_focus(inst,'rbLeagueFocus');
    var master=yyInst(inst,other,YYASSET_REF(0x00000062));
    var roster=inst.rbLeagueView?master.rbNativeLeagueList:master.gmlroster;
    if(!roster||ds_list_size(roster)<=10)return;
    var pages=Math.ceil(ds_list_size(roster)/10),delta=0;
    if(global.gmlgamepad&&global.gmlgp&&Number(global.gmlgp.gmlslot)>=0){
      var slot=global.gmlgp.gmlslot;
      if(gamepad_button_check_pressed(slot,32773))delta=-1;
      if(gamepad_button_check_pressed(slot,32774))delta=1;
    }
    if(!delta&&mouse_check_button_pressed(1)){
      var x=device_mouse_x_to_gui(0),y=device_mouse_y_to_gui(0);
      if(y>=22&&y<=61){
        if(x>=350&&x<=393)delta=-1;
        if(x>=425&&x<=477)delta=1;
      }
    }
    if(delta){
      var next=clamp((inst.rbRosterPage||1)+delta,1,pages);
      if(next!==inst.rbRosterPage){
        inst.rbRosterPage=next;
        rb_dynasty_render_roster_page(inst,other);
      }
    }
  };
  root.gml_Object_obj_roster_Draw_64=function(inst,other) {
    var master=yyInst(inst,other,YYASSET_REF(0x00000062));
    if(!inst.rbLeagueView&&!global.gmlexhibition&&!global.rbCollegeExhibition){
      rb_dynasty_draw_league_button(inst,other);
      if(master&&master.gmlco_mode){
        draw_set_font(global.gmlfnt_small_flex);draw_set_color(16777215);
        draw_set_halign(1);draw_set_valign(1);
        draw_text(30,133,'ACTIVE');
        draw_text(30,145,''+rb_dynasty_user_active_count(master)+' / '+ACTIVE);
        draw_set_halign(0);draw_set_valign(0);
      }
    }
    var roster=inst.rbLeagueView?master.rbNativeLeagueList:master.gmlroster;
    if(!roster||ds_list_size(roster)<=10)return;
    draw_set_font(global.gmlfnt_small_flex);draw_set_color(16777215);
    draw_set_halign(1);
    draw_text(363,35,'<');
    draw_text(412,35,''+inst.rbRosterPage+' / '+Math.ceil(ds_list_size(roster)/10));
    draw_text(451,35,'>');
    if(global.gmlgamepad)draw_text_transformed(414,54,'L1 / R1',.68,.68,0);
    draw_set_halign(0);
  };
  var oldRosterCreate=root.gml_Object_obj_roster_Create_0;
  root.gml_Object_obj_roster_Create_0=function(inst,other){
    var result=oldRosterCreate.apply(this,arguments);
    var master=yyInst(inst,other,YYASSET_REF(0x00000062));
    if(master&&master.gmlco_mode){
      hideOpponentLeagueCosts(master,inst);
      var page=inst.rbLeagueView?master.rbNativeLeaguePage:master.rbRosterPage;
      if(Number(page)>=3){
        inst.rbRosterPage=3;
        rb_dynasty_render_roster_page(inst,other);
      }
      if(inst.rbLeagueView){
        var label=yyInst(inst,other,100501);
        if(label)label.gmltext='PLAYERS '+ds_list_size(master.rbNativeLeagueList)+' / '+CAP;
      }
    }
    return result;
  };


  // Player-development XP is separate from kicking extra-point (XP) stats.
  // Use one match stamp for live, quick-sim and simulated-offense rewards.
  function rb27XpNumber(value,fallback){
    var n=Number(value);return Number.isFinite(n)?n:fallback;
  }
  function rb27XpEligible(master,p){
    return p&&ds_exists(p,1)&&
      rb27XpNumber(ds_map_find_value(p,'condition'),0)>=0&&
      !ds_map_find_value(p,'resting')&&!ds_map_find_value(p,'suspended')&&
      !ds_map_find_value(p,'rb_reserve')&&
      Number(ds_map_find_value(p,'rb_redshirt_year'))!==(Number(master.gmlyear)||1);
  }
  function rb27XpInit(p){
    ['xp','xp_gain','xp_level','xp_dev'].forEach(function(k){
      var v=Number(ds_map_find_value(p,k));
      if(!ds_map_exists(p,k)||!Number.isFinite(v)||
         ((k==='xp_level'||k==='xp_dev')&&v<=0)||
         ((k==='xp'||k==='xp_gain')&&v<0))
        ds_map_set(p,k,k==='xp_level'||k==='xp_dev'?1:0);
    });
  }
  function rb27XpTarget(master,p,stats,backup){
    var pos=Number(ds_map_find_value(p,'position'));
    function stat(k){
      return rb27XpNumber(stats?stats[k]:ds_map_find_value(p,'stat_'+k),0);
    }
    var facility=Math.max(0,rb27XpNumber(master.gmlfacility_training,0));
    var base=Math.max(12,8+facility*2),bonus=0;
    if(backup)base=8+facility*.5;
    else if(pos===1)bonus=stat('yards')*.10+stat('rush_yards')*.10+
      (stat('touchdowns')+stat('rush_touchdowns'))*2.5-stat('int')*2.5-
      stat('sacks')*2.5-stat('fumbles')*5;
    else if(pos===2)bonus=stat('rush_yards')*.3+stat('yards')*.25+
      (stat('touchdowns')+stat('rush_touchdowns'))*5-stat('fumbles')*5;
    else if(pos===3||pos===4)bonus=stat('yards')*(pos===3?.3:.2)+
      stat('touchdowns')*5-stat('fumbles')*5;
    else if(pos===5)base+=6; // OL development must not depend on invalid tackle stats.
    else if(pos===10)bonus=String(ds_map_find_value(p,'rb_depth_pos'))==='P'?
      Math.max(0,stat('attempts'))*2:stat('complete')*4+stat('complete_XP')*2;
    else bonus=stat('tackles')*5+stat('sacks')*5+stat('int')*8+stat('fumbles')*5;
    if(!backup)bonus+=stat('return_yards')*.1+stat('return_tds')*5;
    var training=Number(pos<=5||pos===10?master.gmltraining_reg_of:master.gmltraining_reg_df);
    var multiplier=(training===1?.6:training===3?1.5:1)*
      Math.max(.5,Math.min(2,rb27XpNumber(ds_map_find_value(p,'xp_dev'),1)))*.8;
    return Math.max(backup?5:10,Math.min(200*Math.max(1,
      rb27XpNumber(ds_map_find_value(p,'xp_level'),1)),
      Math.round((base+Math.max(0,bonus))*multiplier)));
  }
  function rb27XpAward(master,p,target,nativeGain){
    var stamp=(Number(master.gmlyear)||1)+':'+Number(master.gmlweek);
    var already=String(ds_map_find_value(p,'rb_dev_xp_stamp'))===stamp?
      Math.max(0,rb27XpNumber(ds_map_find_value(p,'rb_dev_xp_awarded'),0)):0;
    var gain=Math.max(0,Math.round(target-already-nativeGain));
    if(gain)ds_map_set(p,'xp_gain',
      Math.max(0,rb27XpNumber(ds_map_find_value(p,'xp_gain'),0))+gain);
    ds_map_set(p,'rb_dev_xp_stamp',stamp);
    ds_map_set(p,'rb_dev_xp_awarded',already+nativeGain+gain);
  }
  if(typeof root.gml_Script_s_update_stats==='function'){
    var nativeDevelopmentStats=root.gml_Script_s_update_stats;
    root.gml_Script_s_update_stats=function(inst,other){
      var snapshots=[];
      var masters=GetWithArray(YYASSET_REF(0x00000062))||[];
      for(var mi in masters){
        if(!Object.prototype.hasOwnProperty.call(masters,mi))continue;
        var m=masters[mi];
        if(!m||!m.gmlco_mode||!m.gmlroster||!ds_exists(m.gmlroster,2)||
           global.gmlexhibition||global.rbCollegeExhibition)continue;
        for(var i=0;i<ds_list_size(m.gmlroster);i++){
          var p=ds_list_find_value(m.gmlroster,i);
          if(!rb27XpEligible(m,p))continue;
          rb27XpInit(p);
          snapshots.push({master:m,p:p,before:Number(ds_map_find_value(p,'xp_gain')),
            backup:!!ds_map_find_value(p,'backup')&&!ds_map_find_value(p,'kr')});
        }
      }
      var result=nativeDevelopmentStats.apply(this,arguments);
      snapshots.forEach(function(s){
        var p=s.p,m=s.master;
        var gain=Math.max(0,rb27XpNumber(ds_map_find_value(p,'xp_gain'),s.before)-s.before);
        var stamp=(Number(m.gmlyear)||1)+':'+Number(m.gmlweek);
        // Preserve native XP and coordinator bonuses; only top up the match.
        if(String(ds_map_find_value(p,'rb_dev_xp_stamp'))===stamp)return;
        var target=Math.max(rb27XpTarget(m,p,null,s.backup),
          Math.round(gain*(s.backup?1:1.2)));
        rb27XpAward(m,p,target,gain);
      });
      return result;
    };
    var developmentScripts=root.JSON_game&&root.JSON_game.Scripts;
    if(Array.isArray(developmentScripts)){
      for(var di=0;di<developmentScripts.length;di++)
        if(developmentScripts[di]===nativeDevelopmentStats)
          developmentScripts[di]=root.gml_Script_s_update_stats;
    }
  }

  // Quick Sim skips the gameplay controller and the native end-match stat
  // update. Commit an estimated box score to the same native profile fields.
  function rb27RecordQuickSimStats(master, fixture, simulated, offenseOnly) {
    if (!master || !master.gmlco_mode || !master.gmlroster ||
        !ds_exists(master.gmlroster,2) || !fixture || !ds_exists(fixture,1))
      return false;
    var year=Number(master.gmlyear)||1,week=Number(master.gmlweek);
    var myId=Number(master.gmlmyteam_id);
    var awayId=Number(ds_map_find_value(fixture,'away_team'));
    var homeId=Number(ds_map_find_value(fixture,'home_team'));
    if (!Number.isFinite(week) || week<0 || (myId!==awayId && myId!==homeId))
      return false;
    var stamp=year+':'+week+':'+(myId===awayId?homeId:awayId);
    var score=simulated||master.gmltscore;
    if (!score) return false;
    var points=simulated?(myId===awayId?Number(score.away):Number(score.home)):
      Number(score[myId===awayId?0:1]);
    var allowed=simulated?(myId===awayId?Number(score.home):Number(score.away)):
      Number(score[myId===awayId?1:0]);
    if (!Number.isFinite(points) || !Number.isFinite(allowed) || points<0 || allowed<0)
      return false;
    var players=[],active=[],byPos=Object.create(null);
    var stampKey=offenseOnly?'rb_sim_offense_stats_stamp':'rb_qsim_stats_stamp';
    // The game may invoke its postgame handler more than once. A match is
    // recorded atomically for the roster: never re-award QB/K/XP totals.
    for(var si=0;si<ds_list_size(master.gmlroster);si++){
      var saved=ds_list_find_value(master.gmlroster,si);
      if(saved&&ds_exists(saved,1) &&
         String(ds_map_find_value(saved,stampKey))===stamp)return false;
    }
    for (var i=0;i<ds_list_size(master.gmlroster);i++) {
      var p=ds_list_find_value(master.gmlroster,i);
      if(!p || !ds_exists(p,1)) continue;
      players.push(p);
      var condition=Number(ds_map_find_value(p,'condition'));
      if ((Number.isFinite(condition) && condition<0) ||
          !!ds_map_find_value(p,'backup') || !!ds_map_find_value(p,'rb_reserve') ||
          Number(ds_map_find_value(p,'rb_redshirt_year'))===year) continue;
      active.push(p);
      var pos=Number(ds_map_find_value(p,'position'));
      (byPos[pos]||(byPos[pos]=[])).push(p);
    }
    if(!active.length)return false;
    var fields=['attempts','complete','yards','touchdowns','int','sacks',
      'tackles','fumbles','rush_attempts','rush_yards','rush_touchdowns',
      'attempts_XP','complete_XP'];
    var box=new Map();
    players.forEach(function(p){
      var st={};fields.forEach(function(k){st[k]=0;});box.set(p,st);
    });
    function first(pos){return (byPos[pos]||[])[0]||null;}
    function randomRange(low,high){return low+Math.random()*(high-low);}
    var qb=first(1),rbs=byPos[2]||[];
    var targets=(byPos[4]||[]).concat(byPos[3]||[],rbs);
    var totalTD=Math.max(0,Math.min(7,Math.round((points-2)/7)));
    var rushingTD=rbs.length?Math.min(totalTD,Math.random()<.55?1:2):0;
    var passingTD=qb?totalTD-rushingTD:0;
    var passingYards=qb?Math.max(65,Math.round(randomRange(145,290)+points*2)):0;
    var completions=qb?Math.round(randomRange(14,24)+Math.min(10,points/7)):0;
    if(qb){
      var q=box.get(qb);
      q.attempts=completions+Math.round(randomRange(7,16));
      q.complete=completions;q.yards=passingYards;q.touchdowns=passingTD;
      q.int=Math.random()<(allowed>28 ? .30 : .16)?1:0;
      q.rush_attempts=Math.round(randomRange(1,4));
      q.rush_yards=Math.round(randomRange(-5,28));
    }
    if(targets.length && completions){
      var leftC=completions,leftY=passingYards,leftTD=passingTD;
      targets.forEach(function(p,i){
        var slots=targets.length-i;
        var catches=slots===1?leftC:Math.min(leftC,Math.max(0,
          Math.round(leftC/slots*randomRange(.65,1.35))));
        var yards=slots===1?leftY:Math.min(leftY,catches?Math.round(
          leftY*(catches/Math.max(leftC,1))*randomRange(.75,1.15)):0);
        var tds=slots===1?leftTD:Math.min(leftTD,catches?Math.round(
          leftTD*catches/Math.max(leftC,1)):0);
        var st=box.get(p);st.complete+=catches;st.yards+=yards;st.touchdowns+=tds;
        leftC-=catches;leftY-=yards;leftTD-=tds;
      });
    }
    if(rbs.length){
      var rushes=Math.round(randomRange(19,31));
      var yards=Math.round(randomRange(60,160)+points);
      rbs.forEach(function(p,i){
        var fraction=i===0?(rbs.length===1?1:.75):.25/(rbs.length-1);
        var st=box.get(p);
        st.rush_attempts=Math.max(1,Math.round(rushes*fraction));
        st.rush_yards=Math.round(yards*fraction);
        st.rush_touchdowns=i===0?rushingTD:0;
      });
    }
    [6,7,8,9].forEach(function(pos){
      (byPos[pos]||[]).forEach(function(p){
        var st=box.get(p);
        st.tackles=Math.max(1,Math.round(randomRange(2,7)+(allowed>=28?1:0)));
        st.sacks=Math.random()<(pos===6 ? .22 : pos===7 ? .12 : .02)?1:0;
        st.int=Math.random()<((pos===8||pos===9) ? .12 : .04)?1:0;
      });
    });
    // K and P both use native position 10. An old backup flag can hide
    // the kicker from byPos even when that kicker is eligible to play.
    // Never give extra points to the punter when a real kicker is present.
    var kicker=active.filter(function(p){
      return Number(ds_map_find_value(p,'position'))===10 &&
        String(ds_map_find_value(p,'rb_depth_pos'))!=='P';
    })[0] || players.filter(function(p){
      return Number(ds_map_find_value(p,'position'))===10 &&
        String(ds_map_find_value(p,'rb_depth_pos'))==='K' &&
        !ds_map_find_value(p,'rb_reserve') &&
        Number(ds_map_find_value(p,'rb_redshirt_year'))!==year &&
        Number(ds_map_find_value(p,'condition'))>=0;
    })[0] || null;
    if(kicker && box.has(kicker)){
      if(active.indexOf(kicker)===-1)active.push(kicker);
      var k=box.get(kicker);
      k.attempts=Math.max(0,Math.round(points%7===3?1:randomRange(0,2)));
      k.complete=Math.min(k.attempts,Math.round(k.attempts*randomRange(.65,1)));
      k.attempts_XP=totalTD;
      k.complete_XP=Math.max(0,totalTD-(Math.random()<.10?1:0));
    }
    players.forEach(function(p){
      var st=box.get(p),inGame=active.indexOf(p)!==-1;
      var pos=Number(ds_map_find_value(p,'position'));
      // Simulated user drives only supply offense and kicking stats. Never
      // zero or double-credit the defense recorded by the live game.
      if(offenseOnly && pos!==1 && pos!==2 && pos!==3 &&
         pos!==4 && p!==kicker) return;
      fields.forEach(function(key){
        if(offenseOnly && (key==='tackles'||key==='sacks'))return;
        var value=inGame?st[key]:0;
        ds_map_set(p,'stat_'+key,value);
        if(!inGame)return;
        ['season_','career_'].forEach(function(prefix){
          var field=prefix+key;
          // Native saves may omit the XP totals entirely. Create those
          // counters as soon as the quick-sim kicker earns an extra point.
          if(value!==0||ds_map_exists(p,field))
            ds_map_set(p,field,(Number(ds_map_find_value(p,field))||0)+value);
        });
      });
      if(inGame && !offenseOnly){
        ['season_games','career_games'].forEach(function(key){
          ds_map_set(p,key,(Number(ds_map_find_value(p,key))||0)+1);
        });
      }
      // Full Quick Sim never calls native s_update_stats. For simulated
      // offense after a live match, award only the shortfall from that match.
      if(rb27XpEligible(master,p)&&(inGame||!offenseOnly)){
        rb27XpInit(p);
        rb27XpAward(master,p,rb27XpTarget(master,p,st,!inGame),0);
      }
      ds_map_set(p,stampKey,stamp);
    });
    // Clear previously accumulated invalid OL tackles in native user saves,
    // too. There is no defensive tackle role for offensive linemen.
    players.forEach(function(p){
      if(Number(ds_map_find_value(p,'position'))!==5)return;
      ['stat_','season_','career_'].forEach(function(prefix){
        ['tackles','sacks','int'].forEach(function(key){
          if(ds_map_exists(p,prefix+key))ds_map_set(p,prefix+key,0);
        });
      });
    });
    return true;
  }
  root.RBC27QuickSimStats={record:rb27RecordQuickSimStats};
  // Stage 4 -> 5 is the Quick Sim postgame transition, before the native save.
  // Played games use their original stat-collection pipeline instead.
  if(typeof root.gml_Script_s_play==='function'){
    var originalQuickStatsPlay=root.gml_Script_s_play;
    root.gml_Script_s_play=function(_inst,_other,advance){
      try{
        var master=yyInst(_inst,_other,YYASSET_REF(0x00000062));
        if(advance && master && master.gmlco_mode &&
           Number(master.gmlstage)===4){
          var fixture=gml_Script_s_get_human_fixture_by_week(_inst,_other,master.gmlweek);
          if(master.rbQuickSimSavePending===true)
            rb27RecordQuickSimStats(master,fixture,null,false);
          else if(typeof root.rb_phase_enabled==='function' &&
                  !root.rb_phase_enabled('offense') &&
                  !(root.RBC27H2HGameplay&&root.RBC27H2HGameplay.active))
            rb27RecordQuickSimStats(master,fixture,null,true);
        }
      }catch(e){console.error('[RBC27 Quick Sim] Stat generation failed',e);}
      return originalQuickStatsPlay.apply(this,arguments);
    };
    // GameMaker may dispatch script calls through its compiled Scripts table
    // rather than the window export. Rebind that entry as well, so the
    // postgame stat writer actually runs before the native dynasty save.
    var scripts=root.JSON_game&&root.JSON_game.Scripts;
    if(Array.isArray(scripts)){
      for(var idx=0;idx<scripts.length;idx++)
        if(scripts[idx]===originalQuickStatsPlay)
          scripts[idx]=root.gml_Script_s_play;
    }
  }

  // Developer-console command: rbc27SimSeason()
  // Simulates scheduled games through the end of the CURRENT season,
  // retaining the native competition/standings updates and weekly saves.
  // Uses the same quick-sim score generator as the pregame Quick Sim button.
  var seasonDebugRun=null;
  root.rbc27StopSeasonSim=function(){
    if(seasonDebugRun){seasonDebugRun.cancelled=true;console.info('[RBC27 season sim] Stop requested.');}
  };
  root.rbc27SimSeason=function(){
    if(seasonDebugRun&&!seasonDebugRun.cancelled){
      console.warn('[RBC27 season sim] Already running.');return false;
    }
    var master=rb_dynasty_ui_master();
    if(!master||!master.gmlco_mode||!master.gmlschedule||
       !ds_exists(master.gmlschedule,2)){
      console.error('[RBC27 season sim] Open a college dynasty save first.');return false;
    }
    var startingYear=Number(master.gmlyear)||1;
    var maxWeeks=24,steps=0,run={cancelled:false};
    seasonDebugRun=run;
    console.info('[RBC27 season sim] Starting year '+startingYear+
      ' at week '+master.gmlweek+'. Stop with rbc27StopSeasonSim().');
    function finish(reason) {
      if(seasonDebugRun!==run)return;
      seasonDebugRun=null;
      try{gml_Script_s_savegame(master,master);}catch(e){
        console.error('[RBC27 season sim] Final save failed',e);
      }
      console.info('[RBC27 season sim] '+reason+' (year '+master.gmlyear+
        ', week '+master.gmlweek+').');
      // Refresh the menu from the newly simulated schedule, without
      // starting recruiting or moving the dynasty into the next season.
      try{master.gmlstage=1;room_goto(YYASSET_REF(0x0300000e));}
      catch(e){console.warn('[RBC27 season sim] Menu refresh',e);}
    }
    function advance(){
      if(seasonDebugRun!==run)return;
      if(run.cancelled){finish('Stopped');return;}
      if(Number(master.gmlyear)!==startingYear){finish('Season changed');return;}
      if(++steps>maxWeeks){finish('Safety limit reached');return;}
      var week=Number(master.gmlweek)||1;
      var last=0;
      for(var i=0;i<ds_list_size(master.gmlschedule);i++){
        var item=ds_list_find_value(master.gmlschedule,i);
        if(item&&ds_exists(item,1))
          last=Math.max(last,Number(ds_map_find_value(item,'week'))||0);
      }
      if(week>last){finish('Reached end of scheduled season');return;}
      try {
        var fix=gml_Script_s_get_human_fixture_by_week(master,master,week);
        // Skip a game already completed by the user; do not count it twice.
        var already=fix&&fix!==-4&&
          ds_map_find_value(fix,'human_win')!=='unplayed';
        if(!already){
          if(fix&&fix!==-4){
            var awayId=Number(ds_map_find_value(fix,'away_team'));
            var homeId=Number(ds_map_find_value(fix,'home_team'));
            var away=gml_Script_s_get_team_by_id(master,master,awayId);
            var home=gml_Script_s_get_team_by_id(master,master,homeId);
            if(!away||!home||!ds_exists(away,1)||!ds_exists(home,1))
              throw new Error('Invalid team in week '+week);
            var ar=clamp((Number(gml_Script_s_get_team_offense(master,master,away))+
               Number(gml_Script_s_get_team_defense(master,master,away)))/4,.5,5);
            var hr=clamp((Number(gml_Script_s_get_team_offense(master,master,home))+
               Number(gml_Script_s_get_team_defense(master,master,home)))/4,.5,5);
            var result=rb_quick_simulate(ar,hr,{
              userSide:Number(master.gmlmyteam_id)===homeId?1:0,
              homeTier:Number(rb_nil_conference(master,home).level),
              awayTier:Number(rb_nil_conference(master,away).level)
            });
            master.gmltscore=__yy_gml_array_create([result.away,result.home]);
            master.gmlqtr_scores0=__yy_gml_array_create(result.awayQuarters.concat([0]));
            master.gmlqtr_scores1=__yy_gml_array_create(result.homeQuarters.concat([0]));
            var humanPoints=Number(master.gmlmyteam_id)===awayId?result.away:result.home;
            var otherPoints=Number(master.gmlmyteam_id)===awayId?result.home:result.away;
            ds_map_set(fix,'human_win',humanPoints>otherPoints?'win':
              humanPoints<otherPoints?'loss':'tie');
            ds_map_set(fix,'difficulty','Debug Quick Sim');
            ds_map_set(fix,'op_matchlength',master.gmlop_matchlength);
            master.gmlteam=__yy_gml_array_create([away,home]);
            rb27RecordQuickSimStats(master,fix,result);
          }
          // Native schedule processing updates all schools, conference
          // standings, postseason bracket state and history in one pass.
          gml_Script_s_do_schedule(master,master,false);
          gml_Script_s_update_human_fixtures(master,master);
        }
        gml_Script_s_do_next_week(master,master);
        console.info('[RBC27 season sim] Completed week '+week);
      } catch(err) {
        console.error('[RBC27 season sim] Failed during week '+week+
          '; stopping to protect the save',err);
        seasonDebugRun=null;
        return;
      }
      // A separate task per week avoids freezing the game and lets the
      // IndexedDB save queue serialize each weekly checkpoint.
      setTimeout(advance,180);
    }
    setTimeout(advance,0);
    return true;
  };

  // The native profile renderer greys out inactive players after resolving
  // their position colour. Preserve the yellow specialist backing for K/P,
  // without changing their actual availability or roster status.
  var originalProfileDraw=root.gml_Object_obj_player_profile_Draw_64;
  if(typeof originalProfileDraw==='function'){
    root.gml_Object_obj_player_profile_Draw_64=function(inst,other){
      var p=inst&&inst.gmlpmap;
      var valid=!!(p&&ds_exists(p,1));
      var position=valid?Number(ds_map_find_value(p,'position')):0;
      var special=(position===10||position===11)&&
        (!root.global||!root.global.gmlexhibition);
      var hideCost=valid&&(
        Boolean(ds_map_find_value(p,'rb_hide_recruiting_cost'))||
        isOpponentLeagueProfile(inst,other,p));
      var originalRect=root.draw_rectangle_color;
      var originalPrice=root.rb_nil_price_label;
      var originalText=root.gml_Script_draw_hd_text;
      var patchRect=special&&typeof originalRect==='function';
      if(hideCost&&typeof originalPrice==='function')
        root.rb_nil_price_label=function(){return '';};
      // Fallback for engine builds that have bound the original formatter
      // before the wrapper changes it. Suppress just the HRS label, never
      // a player's name, position, or other UI text.
      if(hideCost&&typeof originalText==='function')
        root.gml_Script_draw_hd_text=function(){
          var label=arguments.length>4?String(arguments[4]):'';
          if(label===''||/^\s*[\d,]+\s*HRS\s*$/i.test(label))return;
          return originalText.apply(this,arguments);
        };
      if(patchRect){
        var filled=false;
        root.draw_rectangle_color=function(){
          if(!filled&&arguments.length>=9){
            filled=true;
            var args=Array.prototype.slice.call(arguments);
            args[4]=args[5]=args[6]=args[7]=root.global.gmlc_specialteams;
            return originalRect.apply(this,args);
          }
          return originalRect.apply(this,arguments);
        };
      }
      try{return originalProfileDraw.apply(this,arguments);}
      finally{
        if(patchRect)root.draw_rectangle_color=originalRect;
        if(hideCost&&typeof originalPrice==='function')
          root.rb_nil_price_label=originalPrice;
        if(hideCost&&typeof originalText==='function')
          root.gml_Script_draw_hd_text=originalText;
      }
    };
  }

  // GameMaker's compiled object table captures event function references
  // while RetroBowl.js is parsed. Replacing window functions alone does NOT
  // update that table, which is why the native 1/2-only click handler kept
  // running and the third page never opened.
  if(root.JSON_game && Array.isArray(root.JSON_game.GMObjects)){
    var profileObject=root.JSON_game.GMObjects.find(function(o){
      return o&&o.pName==='obj_player_profile';
    });
    if(profileObject&&typeof originalProfileDraw==='function')
      profileObject.DrawGUI=root.gml_Object_obj_player_profile_Draw_64;
    var rosterObject=root.JSON_game.GMObjects.find(function(o){
      return o&&o.pName==='obj_roster';
    });
    if(rosterObject){
      rosterObject.CreateEvent=root.gml_Object_obj_roster_Create_0;
      rosterObject.StepNormalEvent=root.gml_Object_obj_roster_Step_0;
      rosterObject.DrawGUI=root.gml_Object_obj_roster_Draw_64;
    }
  }
  console.info('[RBC27 roster] 24 active / 30 total, 8 NIL recruits, OLB MLB DB S K P');
})(typeof window!=='undefined'?window:null);
