/* Olympic World: Sprint Program - static data.
   Real-world figures were checked on 31 Dec 2026 against World Athletics pages (records, LA28 schedule and
   qualification system) and are listed in README.md. Everything after 2032 is simulated. */
(function (G) {
  const OSS = (G.OSS = G.OSS || {});

  // Attribute keys: acc (acceleration), top (max velocity), send (speed endurance),
  // endu (400m special endurance), hurd (hurdle technique and rhythm), start (block reaction).
  OSS.ATTRS = ['acc', 'top', 'send', 'endu', 'hurd', 'start'];
  OSS.ATTR_NAMES = { acc: 'Acceleration', top: 'Max velocity', send: 'Speed endurance', endu: '400m endurance', hurd: 'Hurdle technique', start: 'Start and reaction' };

  // t95: time for an event rating of 95 (world-leading form) in still air on an average day.
  // pct: fraction of time added per rating point below 95. Ratings run to about 100 (all-time great).
  // wind: seconds gained per +1.0 m/s tailwind (0 = no wind reading).
  OSS.EVENTS = {
    M60:   { id: 'M60', sex: 'M', name: '60m', dist: 60, indoor: true, t95: 6.37, pct: 0.0022, wind: 0, w: { acc: .48, top: .27, start: .25 }, wr: { t: 6.34, who: 'Christian Coleman (USA)', year: 2018 } },
    M100:  { id: 'M100', sex: 'M', name: '100m', dist: 100, t95: 9.73, pct: 0.0023, wind: 0.050, olympic: true, quota: 56, std: 9.93, w: { acc: .30, top: .52, start: .10, send: .08 }, wr: { t: 9.58, who: 'Usain Bolt (JAM)', year: 2009 } },
    M200:  { id: 'M200', sex: 'M', name: '200m', dist: 200, t95: 19.48, pct: 0.0024, wind: 0.060, olympic: true, quota: 48, std: 19.95, w: { top: .46, send: .40, acc: .10, start: .04 }, wr: { t: 19.19, who: 'Usain Bolt (JAM)', year: 2009 } },
    M400:  { id: 'M400', sex: 'M', name: '400m', dist: 400, t95: 43.40, pct: 0.0029, wind: 0, olympic: true, quota: 48, std: 44.40, w: { send: .42, endu: .38, top: .20 }, wr: { t: 43.03, who: 'Wayde van Niekerk (RSA)', year: 2016 } },
    M400i: { id: 'M400i', sex: 'M', name: '400m (indoor)', dist: 400, indoor: true, t95: 44.75, pct: 0.0029, wind: 0, w: { send: .42, endu: .36, top: .17, acc: .05 }, wr: { t: 44.52, who: 'Khaleb McRae (USA)', year: 2026 } },
    M60H:  { id: 'M60H', sex: 'M', name: '60m hurdles', dist: 60, indoor: true, hurdles: true, t95: 7.28, pct: 0.0026, wind: 0, w: { hurd: .46, acc: .34, start: .12, top: .08 }, wr: { t: 7.27, who: 'Grant Holloway (USA)', year: 2024 } },
    M110H: { id: 'M110H', sex: 'M', name: '110m hurdles', dist: 110, hurdles: true, t95: 12.84, pct: 0.0026, wind: 0.055, olympic: true, quota: 40, std: 13.18, w: { hurd: .46, top: .28, acc: .16, send: .10 }, wr: { t: 12.80, who: 'Aries Merritt (USA)', year: 2012 } },
    M400H: { id: 'M400H', sex: 'M', name: '400m hurdles', dist: 400, hurdles: true, t95: 46.25, pct: 0.0030, wind: 0, olympic: true, quota: 40, std: 48.00, w: { endu: .32, send: .28, hurd: .26, top: .14 }, wr: { t: 45.94, who: 'Karsten Warholm (NOR)', year: 2021 } },
    W60:   { id: 'W60', sex: 'W', name: '60m', dist: 60, indoor: true, t95: 6.95, pct: 0.0023, wind: 0, w: { acc: .48, top: .27, start: .25 }, wr: { t: 6.92, who: 'Irina Privalova (RUS)', year: 1993 } },
    W100:  { id: 'W100', sex: 'W', name: '100m', dist: 100, t95: 10.69, pct: 0.0024, wind: 0.058, olympic: true, quota: 56, std: 10.96, w: { acc: .30, top: .52, start: .10, send: .08 }, wr: { t: 10.49, who: 'Florence Griffith Joyner (USA)', year: 1988 } },
    W200:  { id: 'W200', sex: 'W', name: '200m', dist: 200, t95: 21.78, pct: 0.0025, wind: 0.065, olympic: true, quota: 48, std: 22.25, w: { top: .46, send: .40, acc: .10, start: .04 }, wr: { t: 21.34, who: 'Florence Griffith Joyner (USA)', year: 1988 } },
    W400:  { id: 'W400', sex: 'W', name: '400m', dist: 400, t95: 48.10, pct: 0.0031, wind: 0, olympic: true, quota: 48, std: 49.90, w: { send: .42, endu: .38, top: .20 }, wr: { t: 47.60, who: 'Marita Koch (GDR)', year: 1985 } },
    W400i: { id: 'W400i', sex: 'W', name: '400m (indoor)', dist: 400, indoor: true, t95: 50.00, pct: 0.0031, wind: 0, w: { send: .42, endu: .36, top: .17, acc: .05 }, wr: { t: 49.17, who: 'Femke Bol (NED)', year: 2024 } },
    W60H:  { id: 'W60H', sex: 'W', name: '60m hurdles', dist: 60, indoor: true, hurdles: true, t95: 7.68, pct: 0.0027, wind: 0, w: { hurd: .46, acc: .34, start: .12, top: .08 }, wr: { t: 7.65, who: 'Devynne Charlton (BAH)', year: 2024 } },
    W100H: { id: 'W100H', sex: 'W', name: '100m hurdles', dist: 100, hurdles: true, t95: 12.22, pct: 0.0027, wind: 0.060, olympic: true, quota: 40, std: 12.58, w: { hurd: .46, top: .28, acc: .16, send: .10 }, wr: { t: 12.12, who: 'Tobi Amusan (NGR)', year: 2022 } },
    W400H: { id: 'W400H', sex: 'W', name: '400m hurdles', dist: 400, hurdles: true, t95: 51.50, pct: 0.0032, wind: 0, olympic: true, quota: 40, std: 54.00, w: { endu: .32, send: .28, hurd: .26, top: .14 }, wr: { t: 50.37, who: 'Sydney McLaughlin-Levrone (USA)', year: 2024 } },
  };
  OSS.INDIV_OUTDOOR = ['M100', 'M200', 'M400', 'M110H', 'M400H', 'W100', 'W200', 'W400', 'W100H', 'W400H'];
  OSS.INDIV_INDOOR = ['M60', 'M400i', 'M60H', 'W60', 'W400i', 'W60H'];

  // Relays. base: which individual event rating each leg uses.
  OSS.RELAYS = {
    R4x100M: { id: 'R4x100M', name: '4x100m relay (men)', sex: 'M', base: 'M100', legs: ['M', 'M', 'M', 'M'], olympic: true, wr: { t: 36.84, who: 'Jamaica', year: 2012 } },
    R4x100W: { id: 'R4x100W', name: '4x100m relay (women)', sex: 'W', base: 'W100', legs: ['W', 'W', 'W', 'W'], olympic: true, wr: { t: 40.82, who: 'USA', year: 2012 } },
    R4x400M: { id: 'R4x400M', name: '4x400m relay (men)', sex: 'M', base: 'M400', legs: ['M', 'M', 'M', 'M'], olympic: true, wr: { t: 174.29, who: 'USA', year: 1993 } },
    R4x400W: { id: 'R4x400W', name: '4x400m relay (women)', sex: 'W', base: 'W400', legs: ['W', 'W', 'W', 'W'], olympic: true, wr: { t: 195.17, who: 'Soviet Union', year: 1988 } },
    R4x400X: { id: 'R4x400X', name: '4x400m mixed relay', sex: 'X', base: 'X400', legs: ['M', 'W', 'W', 'M'], olympic: true, wr: { t: 187.41, who: 'USA', year: 2024 } },
    R4x100X: { id: 'R4x100X', name: '4x100m mixed relay', sex: 'X', base: 'X100', legs: ['W', 'M', 'W', 'M'], olympic: true, fromYear: 2028, wr: null },
  };

  // Training focus menu. dev = how much each attribute develops per week at normal load.
  // sharp = change in race sharpness per week. fat = fatigue multiplier. robust = durability gain.
  OSS.FOCUS = {
    general:  { name: 'General preparation', short: 'GPP', dev: { acc: .25, send: .30, endu: .45 }, sharp: -0.035, fat: 0.9, robust: 0.020, note: 'Strength, aerobic base and tissue resilience. Lowers injury risk later.' },
    power:    { name: 'Strength and power', short: 'Power', dev: { acc: .75, start: .35, top: .25 }, sharp: -0.010, fat: 1.0, robust: 0.010, note: 'Heavy lifts, jumps and sled work. Builds acceleration.' },
    speed:    { name: 'Max speed', short: 'Speed', dev: { top: .80, acc: .45, start: .25 }, sharp: 0.050, fat: 1.1, robust: -0.005, note: 'Flying sprints and short starts at full intensity. Sharpens form.' },
    speedEnd: { name: 'Speed endurance', short: 'SpEnd', dev: { send: .80, top: .25, endu: .30 }, sharp: 0.030, fat: 1.2, robust: -0.005, note: '150m to 300m reps at high speed. Core of 200m and 400m work.' },
    lactic:   { name: 'Special endurance', short: 'Lactic', dev: { endu: .85, send: .45 }, sharp: 0.010, fat: 1.35, robust: 0, note: 'Long, hard 300m to 500m reps. Builds the 400m and 400m hurdles finish.' },
    hurdles:  { name: 'Hurdle technique', short: 'Hurdles', dev: { hurd: .90, acc: .20, top: .15 }, sharp: 0.020, fat: 0.9, robust: 0, note: 'Rhythm, trail leg and 400m hurdle stride patterns.' },
    race:     { name: 'Race sharpening', short: 'Race', dev: { start: .25, top: .15, send: .10, hurd: .10 }, sharp: 0.090, fat: 0.8, robust: -0.005, note: 'Low volume, race-pace work and starts. Use in the weeks before a peak.' },
    recovery: { name: 'Recovery', short: 'Rest', dev: {}, sharp: -0.020, fat: 0.25, robust: 0.010, note: 'Easy week. Fatigue drains fast and injuries heal quicker.' },
  };
  OSS.LOADS = ['Off', 'Light', 'Moderate', 'Normal', 'Hard', 'Very hard'];

  // Programme staff. Each level costs more per year and adds a real effect.
  OSS.STAFF = {
    coaching:   { name: 'Coaching', desc: 'Faster development towards each athlete\'s ceiling.', cost: [0, 60, 130, 230, 380] },
    medical:    { name: 'Medical and physio', desc: 'Fewer injuries, quicker returns.', cost: [0, 45, 100, 180, 300] },
    science:    { name: 'Sports science', desc: 'Shows exact fatigue and injury risk; better peaking.', cost: [0, 35, 80, 150, 250] },
    scouting:   { name: 'Scouting', desc: 'More prospects each autumn and sharper potential estimates.', cost: [0, 30, 70, 130, 220] },
    facilities: { name: 'Facilities', desc: 'Larger squad, indoor track access, altitude camps.', cost: [0, 50, 120, 220, 360] },
  };

  // Injury types with realistic weeks out (sprint injury literature: hamstring strains dominate).
  OSS.INJURIES = [
    { name: 'Hamstring strain (grade 1)', w: 32, weeks: [2, 3], potLoss: 0 },
    { name: 'Hamstring strain (grade 2)', w: 18, weeks: [4, 8], potLoss: 0.2 },
    { name: 'Hamstring tear (grade 3)', w: 4, weeks: [12, 20], potLoss: 1.0 },
    { name: 'Calf strain', w: 10, weeks: [2, 4], potLoss: 0 },
    { name: 'Achilles tendinopathy', w: 9, weeks: [4, 10], potLoss: 0.4 },
    { name: 'Hip flexor strain', w: 7, weeks: [2, 5], potLoss: 0 },
    { name: 'Ankle sprain', w: 6, weeks: [1, 4], potLoss: 0 },
    { name: 'Lumbar spine stress reaction', w: 4, weeks: [6, 12], potLoss: 0.5 },
    { name: 'Tibial stress fracture', w: 3, weeks: [8, 12], potLoss: 0.4 },
    { name: 'Achilles tendon rupture', w: 1, weeks: [36, 52], potLoss: 4.0 },
  ];

  // Name pools by region (invented combinations).
  OSS.NAMES = {
    anglo: { m: ['James', 'Noah', 'Ethan', 'Marcus', 'Tyler', 'Jordan', 'Caleb', 'Isaiah', 'Mason', 'Logan', 'Elijah', 'Cameron', 'Darius', 'Owen', 'Jalen', 'Tristan'], f: ['Ava', 'Maya', 'Taylor', 'Jasmine', 'Brianna', 'Kayla', 'Morgan', 'Sydney', 'Hailey', 'Aaliyah', 'Grace', 'Madison', 'Alexis', 'Jada', 'Chloe', 'Imani'], s: ['Walker', 'Brooks', 'Harris', 'Bennett', 'Reed', 'Carter', 'Hayes', 'Bryant', 'Foster', 'Mitchell', 'Ward', 'Jenkins', 'Pierce', 'Grant', 'Sutton', 'Barrett', 'Lawson', 'Whitfield'] },
    carib: { m: ['Shamar', 'Rohan', 'Akeem', 'Dwayne', 'Kemar', 'Jevaughn', 'Andre', 'Tarik', 'Javon', 'Shane', 'Ackeem', 'Romario', 'Nigel', 'Devon'], f: ['Shanice', 'Kimone', 'Tia', 'Natasha', 'Briana', 'Tanisha', 'Danielle', 'Ashanti', 'Kadine', 'Nickesha'], s: ['Campbell', 'McLeod', 'Forbes', 'Gayle', 'Morrison', 'Blake', 'Richards', 'Thompson', 'Clarke', 'Francis', 'Dixon', 'Barnes', 'Lindo', 'Brown', 'Facey', 'Hylton', 'Powell', 'Ellis'] },
    westAfr: { m: ['Chidi', 'Emeka', 'Tobi', 'Kwame', 'Seun', 'Femi', 'Kofi', 'Ibrahim', 'Yaw', 'Uche', 'Tunde', 'Ade', 'Abdul', 'Kelechi'], f: ['Ngozi', 'Adaeze', 'Funmi', 'Ama', 'Chioma', 'Esther', 'Blessing', 'Yetunde', 'Akosua', 'Favour', 'Ifeoma', 'Grace', 'Rita', 'Joy'], s: ['Okafor', 'Adeyemi', 'Mensah', 'Eze', 'Okonkwo', 'Bello', 'Asante', 'Owusu', 'Nwosu', 'Balogun', 'Oduya', 'Boateng', 'Ajayi', 'Danso', 'Ogunleye', 'Koné', 'Traoré', 'Diallo'] },
    eastAfr: { m: ['Brian', 'Kevin', 'Collins', 'Dennis', 'Victor', 'Moses', 'Elvis', 'Felix', 'Wycliffe', 'Kelvin', 'Ronald', 'Amos'], f: ['Mercy', 'Faith', 'Gladys', 'Purity', 'Joyce', 'Winnie', 'Esther', 'Hellen', 'Beatrice', 'Sharon', 'Lucy', 'Edith'], s: ['Otieno', 'Kiprop', 'Wanyama', 'Omondi', 'Mutua', 'Chebet', 'Mwangi', 'Kipkoech', 'Wekesa', 'Ndungu', 'Achieng', 'Kariuki'] },
    southAfr: { m: ['Thabo', 'Sipho', 'Lesego', 'Kagiso', 'Tumelo', 'Bayanda', 'Ofentse', 'Neo', 'Wandile', 'Kabelo', 'Tebogo', 'Luyanda', 'Mpho', 'Dylan'], f: ['Lerato', 'Naledi', 'Zanele', 'Boitumelo', 'Thandiwe', 'Kgothatso', 'Ayanda', 'Palesa', 'Refilwe', 'Nomsa', 'Tshepiso', 'Amogelang'], s: ['Dlamini', 'Mokoena', 'Ndlovu', 'Khumalo', 'Molefe', 'Sithole', 'Nkosi', 'Modise', 'Mabuza', 'Seleka', 'Maphosa', 'Ramotswe', 'Kgosi', 'Van Wyk'] },
    french: { m: ['Lucas', 'Hugo', 'Mathis', 'Rayan', 'Jules', 'Enzo', 'Théo', 'Yanis', 'Bastien', 'Moussa', 'Kylian', 'Amaury'], f: ['Léa', 'Chloé', 'Manon', 'Inès', 'Camille', 'Jade', 'Maëlle', 'Océane', 'Aïcha', 'Clémence', 'Sarah'], s: ['Martin', 'Bernard', 'Dubois', 'Laurent', 'Lefèvre', 'Moreau', 'Girard', 'Fontaine', 'Mercier', 'Lemaire', 'Bonnet', 'Diarra', 'Zézé', 'Rousseau'] },
    german: { m: ['Lukas', 'Jonas', 'Felix', 'Leon', 'Maximilian', 'Paul', 'Niklas', 'Tim', 'Jannik', 'Moritz', 'Owen', 'Joshua'], f: ['Lena', 'Lea', 'Hanna', 'Sophie', 'Laura', 'Jana', 'Lisa', 'Gina', 'Rebekka', 'Alexandra', 'Tatjana', 'Mia'], s: ['Müller', 'Schmidt', 'Schneider', 'Fischer', 'Weber', 'Becker', 'Hoffmann', 'Koch', 'Richter', 'Krüger', 'Lange', 'Brandt', 'Ansah', 'Vogel'] },
    dutch: { m: ['Daan', 'Sem', 'Lars', 'Thijs', 'Bram', 'Ruben', 'Jesse', 'Nick', 'Joris', 'Ramsey', 'Timo'], f: ['Lieke', 'Sanne', 'Lisanne', 'Nadine', 'Eveline', 'Jamile', 'Zoë', 'Britt', 'Marije', 'Tasa', 'Naomi'], s: ['de Vries', 'Jansen', 'van Dijk', 'Bakker', 'Visser', 'Smit', 'Meijer', 'de Boer', 'Mulder', 'Bos', 'Vos', 'Peters', 'Hendriks', 'van Leeuwen'] },
    italian: { m: ['Lorenzo', 'Matteo', 'Filippo', 'Davide', 'Andrea', 'Fausto', 'Lorenzo', 'Chituru', 'Edoardo', 'Samuele', 'Diego'], f: ['Giulia', 'Sofia', 'Alice', 'Zaynab', 'Dalia', 'Chiara', 'Gloria', 'Anna', 'Martina', 'Elena', 'Irene', 'Larissa'], s: ['Rossi', 'Russo', 'Ferrari', 'Esposito', 'Bianchi', 'Romano', 'Colombo', 'Ricci', 'Marino', 'Greco', 'Conti', 'Gallo', 'De Luca', 'Mancini'] },
    spanish: { m: ['Alejandro', 'Daniel', 'Pablo', 'Javier', 'Sergio', 'Adrián', 'Diego', 'Carlos', 'Mario', 'Alvaro', 'Jesús', 'Bruno'], f: ['Lucía', 'María', 'Paula', 'Carmen', 'Sara', 'Laura', 'Marta', 'Fátima', 'Elena', 'Andrea', 'Sofía', 'Irene'], s: ['García', 'Martínez', 'López', 'Sánchez', 'Pérez', 'Gómez', 'Hernández', 'Díaz', 'Moreno', 'Álvarez', 'Romero', 'Navarro', 'Ruiz', 'Torres'] },
    latin: { m: ['Anderson', 'Yeferson', 'Luis', 'José', 'Jhon', 'Alexander', 'Erick', 'Paulo', 'Felipe', 'Gabriel', 'Renan'], f: ['Ana', 'Yarisley', 'Rosa', 'Vitória', 'Valeria', 'Gabriela', 'Lorena', 'Daniela', 'Camila', 'Yanelis'], s: ['Silva', 'Santos', 'Rodríguez', 'Pérez', 'Gómez', 'Herrera', 'Castillo', 'Mena', 'Peña', 'Oliveira', 'Souza', 'Valdés', 'Ramírez', 'Cedeño'] },
    nordic: { m: ['Magnus', 'Erik', 'Henrik', 'Jakob', 'Oskar', 'Sindre', 'Elias', 'Mathias', 'Andreas', 'Emil', 'Viktor'], f: ['Ingrid', 'Ida', 'Nora', 'Emma', 'Julie', 'Astrid', 'Henriette', 'Maja', 'Elin', 'Thea', 'Sara', 'Linnea'], s: ['Hansen', 'Johansen', 'Olsen', 'Larsen', 'Andersen', 'Nilsen', 'Berg', 'Haugen', 'Lund', 'Dahl', 'Lindqvist', 'Sandberg'] },
    slavic: { m: ['Jakub', 'Kacper', 'Mateusz', 'Oleksandr', 'Tomáš', 'Dominik', 'Patryk', 'Ivan', 'Filip', 'Pavel', 'Marek', 'Bohdan'], f: ['Natalia', 'Anna', 'Ewelina', 'Kateryna', 'Iga', 'Justyna', 'Tereza', 'Pia', 'Marika', 'Yuliia', 'Klára', 'Zofia'], s: ['Nowak', 'Kowalski', 'Wiśniewski', 'Kamiński', 'Shevchenko', 'Novák', 'Lewandowski', 'Zieliński', 'Bondarenko', 'Svoboda', 'Kaczmarek', 'Dvořák'] },
    japanese: { m: ['Hiroki', 'Yuki', 'Sota', 'Ryota', 'Haruto', 'Kenji', 'Takumi', 'Daiki', 'Shota', 'Koki', 'Yoshihide', 'Abdul'], f: ['Yui', 'Haruka', 'Misaki', 'Rina', 'Sakura', 'Aoi', 'Mio', 'Nanako', 'Yuna', 'Kana', 'Chisato', 'Ayaka'], s: ['Sato', 'Suzuki', 'Takahashi', 'Tanaka', 'Watanabe', 'Ito', 'Yamamoto', 'Nakamura', 'Kobayashi', 'Kato', 'Yoshida', 'Yamada', 'Sasaki', 'Murakami'] },
    chinese: { m: ['Wei', 'Hao', 'Jun', 'Yang', 'Lei', 'Tao', 'Ming', 'Xuhang', 'Yuhao', 'Shuai'], f: ['Mengjie', 'Yuting', 'Xiaoling', 'Jing', 'Li', 'Yan', 'Manqi', 'Lingwei', 'Hui', 'Xin', 'Qian', 'Yue'], s: ['Wang', 'Li', 'Zhang', 'Liu', 'Chen', 'Yang', 'Zhao', 'Huang', 'Zhou', 'Wu', 'Xu', 'Sun', 'Ge', 'Xie'] },
    arabic: { m: ['Abdelrahman', 'Youssef', 'Omar', 'Khalid', 'Hamza', 'Ali', 'Ammar', 'Mohammed', 'Saeed', 'Bassem', 'Fahad', 'Tariq'], f: ['Salwa', 'Aminat', 'Fatima', 'Mariam', 'Noor', 'Layla', 'Hajar', 'Kemi', 'Edidiong', 'Lina', 'Dana', 'Reem'], s: ['Al-Harbi', 'Al-Mansouri', 'Hassan', 'Saleh', 'Ibrahim', 'Al-Shammari', 'Nasser', 'Rashid', 'Farouk', 'Yousif'] },
    indian: { m: ['Arjun', 'Rohit', 'Karan', 'Vikram', 'Rahul', 'Aditya', 'Manikanta', 'Siddharth', 'Rajesh'], f: ['Priya', 'Jyothi', 'Kavya', 'Ananya', 'Vithya', 'Sneha', 'Nithya', 'Pooja', 'Kiran', 'Tamanna'], s: ['Sharma', 'Singh', 'Kumar', 'Patel', 'Reddy', 'Nair', 'Das', 'Yadav', 'Iyer', 'Pillai', 'Rao', 'Gill', 'Borgohain', 'Menon'] },
    turkish: { m: ['Emre', 'Mert', 'Burak', 'Kaan', 'Yasin', 'Oğuz', 'Can', 'Berke', 'Ramil', 'Efe'], f: ['Elif', 'Zeynep', 'Ece', 'Melis', 'Simay', 'Buse', 'Derya', 'Ayşe', 'Nazlı', 'Ceren'], s: ['Yılmaz', 'Kaya', 'Demir', 'Şahin', 'Çelik', 'Aydın', 'Öztürk', 'Arslan', 'Koç', 'Kurt'] },
    korean: { m: ['Minjun', 'Jiho', 'Seojun', 'Hyunwoo', 'Dohyun', 'Jaehyun', 'Sunghoon', 'Taeyang'], f: ['Seoyeon', 'Jiwoo', 'Minseo', 'Hayoon', 'Yuna', 'Eunji', 'Soyeon', 'Dahye'], s: ['Kim', 'Lee', 'Park', 'Choi', 'Jung', 'Kang', 'Cho', 'Yoon', 'Jang', 'Lim'] },
    oceania: { m: ['Jack', 'Lachlan', 'Riley', 'Cooper', 'Rohan', 'Jake', 'Mitchell', 'Tom', 'Josh', 'Liam', 'Hamish'], f: ['Olivia', 'Bree', 'Georgia', 'Ella', 'Mia', 'Zoe', 'Isabella', 'Ruby', 'Tayla', 'Jessica', 'Mackenzie'], s: ['Smith', 'Jones', 'Williams', 'Kelly', 'Murphy', 'Taylor', 'Wilson', 'Robinson', 'Hall', "O'Brien", 'Browning', 'Mills', 'Ng'] },
  };

  // Countries. dM/dF: sprint depth (0-1), drives the size and quality of the domestic pool.
  // wealth: drives federation funding. region: continental championships. cw: Commonwealth member.
  // nat: national outdoor championships {name, wk, olyWk, olyName}. ind: national indoor championships name or null.
  // policy: 'trials' = top three at nationals with the standard or a ranking place go;
  //         'champ' = national champion with a qualifying mark goes, then best ranked;
  //         'rank'  = best ranked qualified athletes go.
  const C = [];
  function c(code, name, flag, names, region, dM, dF, wealth, nat, ind, policy, cw) {
    C.push({ code, name, flag, names, region, dM, dF, wealth, nat, ind, policy, cw: !!cw });
  }
  c('USA', 'United States', '🇺🇸', 'anglo', 'NAM', 1.0, 1.0, 1.0, { name: 'USATF Outdoor Championships', wk: 27, olyWk: 26, olyName: 'U.S. Olympic Team Trials' }, 'USATF Indoor Championships', 'trials');
  c('JAM', 'Jamaica', '🇯🇲', 'carib', 'NAM', 0.92, 0.96, 0.30, { name: 'JAAA National Senior Championships', wk: 26 }, null, 'trials', 1);
  c('GBR', 'Great Britain', '🇬🇧', 'anglo', 'EUR', 0.58, 0.62, 0.80, { name: 'UK Athletics Championships', wk: 31, olyWk: 26 }, 'UK Indoor Athletics Championships', 'champ', 1);
  c('CAN', 'Canada', '🇨🇦', 'anglo', 'NAM', 0.55, 0.42, 0.75, { name: 'Canadian Track and Field Championships', wk: 31, olyWk: 26 }, 'Canadian Indoor Championships', 'champ', 1);
  c('TTO', 'Trinidad and Tobago', '🇹🇹', 'carib', 'NAM', 0.50, 0.33, 0.30, { name: 'NAAA National Senior Championships', wk: 26 }, null, 'champ', 1);
  c('BAH', 'The Bahamas', '🇧🇸', 'carib', 'NAM', 0.36, 0.45, 0.35, { name: 'BAAA National Championships', wk: 25 }, null, 'champ', 1);
  c('LCA', 'Saint Lucia', '🇱🇨', 'carib', 'NAM', 0.08, 0.30, 0.15, { name: 'Saint Lucia National Championships', wk: 24 }, null, 'rank', 1);
  c('DOM', 'Dominican Republic', '🇩🇴', 'latin', 'NAM', 0.28, 0.35, 0.20, { name: 'Campeonato Nacional de Atletismo', wk: 25 }, null, 'rank');
  c('CUB', 'Cuba', '🇨🇺', 'latin', 'NAM', 0.34, 0.33, 0.15, { name: 'Campeonato Nacional de Cuba', wk: 21 }, null, 'rank');
  c('MEX', 'Mexico', '🇲🇽', 'spanish', 'NAM', 0.18, 0.15, 0.35, { name: 'Campeonato Nacional de Primera Fuerza', wk: 25 }, null, 'rank');
  c('BRA', 'Brazil', '🇧🇷', 'latin', 'SAM', 0.40, 0.28, 0.40, { name: 'Troféu Brasil de Atletismo', wk: 24 }, null, 'champ');
  c('COL', 'Colombia', '🇨🇴', 'latin', 'SAM', 0.20, 0.20, 0.25, { name: 'Campeonato Nacional de Mayores', wk: 23 }, null, 'rank');
  c('VEN', 'Venezuela', '🇻🇪', 'latin', 'SAM', 0.18, 0.15, 0.10, { name: 'Campeonato Nacional de Venezuela', wk: 23 }, null, 'rank');
  c('ECU', 'Ecuador', '🇪🇨', 'latin', 'SAM', 0.14, 0.18, 0.15, { name: 'Campeonato Nacional de Ecuador', wk: 23 }, null, 'rank');
  c('NGR', 'Nigeria', '🇳🇬', 'westAfr', 'AFR', 0.55, 0.62, 0.25, { name: 'AFN National Championships', wk: 27 }, null, 'champ', 1);
  c('GHA', 'Ghana', '🇬🇭', 'westAfr', 'AFR', 0.38, 0.25, 0.18, { name: 'Ghana National Championships', wk: 26 }, null, 'champ', 1);
  c('CIV', "Côte d'Ivoire", '🇨🇮', 'french', 'AFR', 0.28, 0.36, 0.15, { name: 'Championnats Nationaux de Côte d\'Ivoire', wk: 25 }, null, 'rank');
  c('RSA', 'South Africa', '🇿🇦', 'southAfr', 'AFR', 0.62, 0.30, 0.45, { name: 'ASA Senior Track and Field Championships', wk: 16 }, null, 'champ', 1);
  c('BOT', 'Botswana', '🇧🇼', 'southAfr', 'AFR', 0.52, 0.28, 0.30, { name: 'BAA National Senior Championships', wk: 22 }, null, 'champ', 1);
  c('KEN', 'Kenya', '🇰🇪', 'eastAfr', 'AFR', 0.36, 0.30, 0.20, { name: 'Athletics Kenya National Championships', wk: 25 }, null, 'champ', 1);
  c('ZAM', 'Zambia', '🇿🇲', 'southAfr', 'AFR', 0.24, 0.18, 0.10, { name: 'Zambia National Championships', wk: 22 }, null, 'rank', 1);
  c('FRA', 'France', '🇫🇷', 'french', 'EUR', 0.46, 0.45, 0.75, { name: 'Championnats de France Élite', wk: 30, olyWk: 26 }, 'Championnats de France Élite en salle', 'champ');
  c('GER', 'Germany', '🇩🇪', 'german', 'EUR', 0.40, 0.46, 0.80, { name: 'Deutsche Meisterschaften', wk: 31, olyWk: 26 }, 'Deutsche Hallenmeisterschaften', 'champ');
  c('ITA', 'Italy', '🇮🇹', 'italian', 'EUR', 0.50, 0.36, 0.65, { name: 'Campionati Italiani Assoluti', wk: 27, olyWk: 26 }, 'Campionati Italiani Assoluti Indoor', 'champ');
  c('NED', 'Netherlands', '🇳🇱', 'dutch', 'EUR', 0.36, 0.52, 0.72, { name: 'NK Atletiek', wk: 27, olyWk: 26 }, 'NK Indoor Atletiek', 'champ');
  c('BEL', 'Belgium', '🇧🇪', 'french', 'EUR', 0.36, 0.36, 0.65, { name: 'Belgian Athletics Championships', wk: 30, olyWk: 26 }, 'Belgian Indoor Championships', 'champ');
  c('ESP', 'Spain', '🇪🇸', 'spanish', 'EUR', 0.30, 0.30, 0.60, { name: 'Campeonato de España Absoluto', wk: 30, olyWk: 26 }, 'Campeonato de España en Pista Cubierta', 'champ');
  c('POL', 'Poland', '🇵🇱', 'slavic', 'EUR', 0.30, 0.42, 0.55, { name: 'Mistrzostwa Polski', wk: 30, olyWk: 26 }, 'Halowe Mistrzostwa Polski', 'champ');
  c('NOR', 'Norway', '🇳🇴', 'nordic', 'EUR', 0.32, 0.22, 0.85, { name: 'NM i friidrett', wk: 32, olyWk: 26 }, 'NM i friidrett innendørs', 'champ');
  c('SWE', 'Sweden', '🇸🇪', 'nordic', 'EUR', 0.24, 0.22, 0.75, { name: 'Svenska mästerskapen', wk: 31, olyWk: 26 }, 'Inomhus-SM', 'champ');
  c('SUI', 'Switzerland', '🇨🇭', 'german', 'EUR', 0.30, 0.45, 0.85, { name: 'Schweizer Meisterschaften', wk: 31, olyWk: 26 }, 'Schweizer Hallenmeisterschaften', 'champ');
  c('IRL', 'Ireland', '🇮🇪', 'anglo', 'EUR', 0.24, 0.30, 0.70, { name: 'Irish Life Health National Championships', wk: 31, olyWk: 26 }, 'National Indoor Championships', 'champ');
  c('POR', 'Portugal', '🇵🇹', 'latin', 'EUR', 0.24, 0.20, 0.45, { name: 'Campeonato Nacional de Portugal', wk: 30, olyWk: 26 }, 'Campeonato Nacional de Pista Coberta', 'champ');
  c('CZE', 'Czechia', '🇨🇿', 'slavic', 'EUR', 0.20, 0.28, 0.50, { name: 'Mistrovství České republiky', wk: 30, olyWk: 26 }, 'Halové mistrovství ČR', 'champ');
  c('UKR', 'Ukraine', '🇺🇦', 'slavic', 'EUR', 0.20, 0.30, 0.25, { name: 'Ukrainian Championships', wk: 30, olyWk: 26 }, 'Ukrainian Indoor Championships', 'champ');
  c('TUR', 'Türkiye', '🇹🇷', 'turkish', 'EUR', 0.24, 0.16, 0.40, { name: 'Türkiye Şampiyonası', wk: 28, olyWk: 25 }, 'Türkiye Salon Şampiyonası', 'champ');
  c('JPN', 'Japan', '🇯🇵', 'japanese', 'ASI', 0.46, 0.20, 0.80, { name: 'Japan Championships', wk: 24 }, null, 'champ');
  c('CHN', 'China', '🇨🇳', 'chinese', 'ASI', 0.40, 0.34, 0.60, { name: 'Chinese Athletics Championships', wk: 25 }, 'Chinese Indoor Championships', 'champ');
  c('KOR', 'South Korea', '🇰🇷', 'korean', 'ASI', 0.15, 0.10, 0.60, { name: 'KBS Cup National Championships', wk: 24 }, null, 'rank');
  c('IND', 'India', '🇮🇳', 'indian', 'ASI', 0.22, 0.18, 0.35, { name: 'National Inter-State Senior Championships', wk: 25 }, null, 'champ', 1);
  c('QAT', 'Qatar', '🇶🇦', 'arabic', 'ASI', 0.30, 0.05, 0.80, { name: 'Qatar National Championships', wk: 20 }, null, 'rank');
  c('KSA', 'Saudi Arabia', '🇸🇦', 'arabic', 'ASI', 0.22, 0.05, 0.70, { name: 'Saudi National Championships', wk: 20 }, null, 'rank');
  c('BRN', 'Bahrain', '🇧🇭', 'arabic', 'ASI', 0.20, 0.35, 0.65, { name: 'Bahrain National Championships', wk: 20 }, null, 'rank');
  c('AUS', 'Australia', '🇦🇺', 'oceania', 'OCE', 0.40, 0.40, 0.80, { name: 'Australian Athletics Championships', wk: 15 }, null, 'champ', 1);
  c('NZL', 'New Zealand', '🇳🇿', 'oceania', 'OCE', 0.15, 0.15, 0.70, { name: 'New Zealand Track and Field Championships', wk: 12 }, null, 'rank', 1);
  OSS.COUNTRIES = C;
  OSS.COUNTRY = Object.fromEntries(C.map((x) => [x.code, x]));

  // Real announced hosts. After 2032 the hosts are drawn by the game from cities that have bid or shown interest.
  OSS.OLYMPIC_HOSTS = { 2028: { city: 'Los Angeles', country: 'USA', wk: 29, real: true }, 2032: { city: 'Brisbane', country: 'AUS', wk: 31, real: true } };
  OSS.FUTURE_OLY_CITIES = ['Doha', 'Ahmedabad', 'Istanbul', 'Berlin', 'Nusantara', 'Madrid', 'Seoul', 'Budapest', 'Santiago', 'Toronto', 'Cape Town', 'Copenhagen', 'Jakarta', 'Rio de Janeiro', 'Mumbai', 'Kuala Lumpur', 'Nairobi', 'Amsterdam', 'Sydney', 'Tokyo', 'Paris', 'London', 'Shanghai', 'Mexico City', 'Rome', 'Lagos', 'Stockholm', 'Montreal', 'Singapore', 'Buenos Aires'];
  OSS.WORLDS_HOSTS = { 2027: { city: 'Beijing', wk: 37, real: true } };
  OSS.FUTURE_WORLDS_CITIES = ['Rome', 'London', 'Eugene', 'Nanjing', 'Kingston', 'Nairobi', 'Doha', 'Lausanne', 'Melbourne', 'Seoul', 'Johannesburg', 'Monaco', 'Zurich', 'Gothenburg', 'Edmonton', 'Bangkok', 'Lima', 'Osaka', 'Warsaw', 'Lisbon'];
  OSS.INDOOR_HOSTS = { 2028: { city: 'Odisha', real: true }, 2030: { city: 'Astana', real: true } };
  OSS.FUTURE_INDOOR_CITIES = ['Glasgow', 'Belgrade', 'Toruń', 'Nanjing', 'Birmingham', 'Portland', 'Istanbul', 'Liévin', 'Apeldoorn', 'Madrid', 'Doha', 'Ostrava'];

  // Diamond League style meetings (real meeting names; which sprint events each holds is set each season).
  OSS.DL_MEETS = [
    { name: 'Doha Diamond League', city: 'Doha', wk: 18 }, { name: 'Shanghai/Keqiao Diamond League', city: 'Shanghai', wk: 19 },
    { name: 'Meeting International Mohammed VI', city: 'Rabat', wk: 21 }, { name: 'Golden Gala Pietro Mennea', city: 'Rome', wk: 22 },
    { name: 'Bislett Games', city: 'Oslo', wk: 23 }, { name: 'BAUHAUS-galan', city: 'Stockholm', wk: 24 },
    { name: 'Meeting de Paris', city: 'Paris', wk: 25 }, { name: 'Prefontaine Classic', city: 'Eugene', wk: 27 },
    { name: 'Herculis', city: 'Monaco', wk: 28 }, { name: 'London Athletics Meet', city: 'London', wk: 29 },
    { name: 'Athletissima', city: 'Lausanne', wk: 33 }, { name: 'Kamila Skolimowska Memorial', city: 'Chorzów', wk: 34 },
    { name: 'Memorial Van Damme', city: 'Brussels', wk: 35 },
  ];
  OSS.INDOOR_TOUR = [
    { name: 'New Balance Indoor Grand Prix', city: 'Boston', wk: 5 }, { name: 'Millrose Games', city: 'New York', wk: 6 },
    { name: 'ISTAF Indoor', city: 'Berlin', wk: 6 }, { name: 'Czech Indoor Gala', city: 'Ostrava', wk: 5 },
    { name: 'Copernicus Cup', city: 'Toruń', wk: 7 }, { name: 'Meeting Hauts-de-France Pas-de-Calais', city: 'Liévin', wk: 7 },
    { name: 'World Indoor Tour Madrid', city: 'Madrid', wk: 9 },
  ];

  OSS.REGIONS = { NAM: 'North and Central America', SAM: 'South America', EUR: 'Europe', AFR: 'Africa', ASI: 'Asia', OCE: 'Oceania' };
  OSS.START_YEAR = 2027;
  OSS.FIRST_GAMES = 2028;
  OSS.GAMES_COUNT = 24; // 2028 to 2120
  OSS.LAST_YEAR = OSS.FIRST_GAMES + 4 * (OSS.GAMES_COUNT - 1);
})(typeof window !== 'undefined' ? window : globalThis);
/* Kit colours by country: [vest, shorts, trim]. */
(function (G) {
  const OSS = G.OSS;
  OSS.KIT = {
    USA: ['#1b3a8c', '#c8102e', '#ffffff'], JAM: ['#ffd100', '#009b3a', '#111111'], GBR: ['#012169', '#c8102e', '#ffffff'], CAN: ['#d80621', '#ffffff', '#d80621'],
    TTO: ['#ce1126', '#111111', '#ffffff'], BAH: ['#00abc9', '#ffc72c', '#111111'], LCA: ['#66ccff', '#fcd116', '#111111'], DOM: ['#002d62', '#ce1126', '#ffffff'],
    CUB: ['#d21034', '#002a8f', '#ffffff'], MEX: ['#006847', '#ffffff', '#ce1126'], BRA: ['#ffdf00', '#009c3b', '#002776'], COL: ['#fcd116', '#003893', '#ce1126'],
    VEN: ['#cf142b', '#00247d', '#ffcc00'], ECU: ['#ffdd00', '#034ea2', '#ed1c24'], NGR: ['#008751', '#ffffff', '#008751'], GHA: ['#ce1126', '#006b3f', '#fcd116'],
    CIV: ['#f77f00', '#009e60', '#ffffff'], RSA: ['#007749', '#ffb81c', '#001489'], BOT: ['#75aadb', '#111111', '#ffffff'], KEN: ['#bb0000', '#006600', '#111111'],
    ZAM: ['#198a00', '#de2010', '#ef7d00'], FRA: ['#0055a4', '#0055a4', '#ef4135'], GER: ['#1a1a1a', '#dd0000', '#ffce00'], ITA: ['#0064aa', '#ffffff', '#009246'],
    NED: ['#ff6c00', '#ff6c00', '#21468b'], BEL: ['#1a1a1a', '#fae042', '#ed2939'], ESP: ['#c60b1e', '#ffc400', '#c60b1e'], POL: ['#ffffff', '#dc143c', '#dc143c'],
    NOR: ['#ba0c2f', '#00205b', '#ffffff'], SWE: ['#006aa7', '#fecc00', '#006aa7'], SUI: ['#d52b1e', '#d52b1e', '#ffffff'], IRL: ['#169b62', '#ffffff', '#ff883e'],
    POR: ['#c8102e', '#006600', '#ffd700'], CZE: ['#11457e', '#ffffff', '#d7141a'], UKR: ['#0057b7', '#ffd700', '#0057b7'], TUR: ['#e30a17', '#ffffff', '#e30a17'],
    JPN: ['#ffffff', '#bc002d', '#bc002d'], CHN: ['#de2910', '#ffde00', '#de2910'], KOR: ['#ffffff', '#003478', '#c60c30'], IND: ['#ff9933', '#138808', '#000080'],
    QAT: ['#8a1538', '#ffffff', '#8a1538'], KSA: ['#006c35', '#ffffff', '#006c35'], BRN: ['#ce1126', '#ffffff', '#ce1126'], AUS: ['#00843d', '#ffcd00', '#00843d'],
    NZL: ['#111111', '#111111', '#ffffff'],
  };
})(typeof window !== 'undefined' ? window : globalThis);
/* Hometowns for athlete profiles. */
(function (G) {
  G.OSS.CITIES = {
    USA: ['Houston', 'Atlanta', 'Los Angeles', 'Dallas', 'Miami', 'Chicago', 'Baton Rouge', 'Gainesville', 'Phoenix', 'Charlotte'], JAM: ['Kingston', 'Spanish Town', 'Montego Bay', 'Mandeville', 'May Pen', 'Trelawny'],
    GBR: ['London', 'Birmingham', 'Manchester', 'Glasgow', 'Leeds', 'Cardiff', 'Bristol'], CAN: ['Toronto', 'Montreal', 'Calgary', 'Vancouver', 'Ottawa', 'Edmonton'],
    TTO: ['Port of Spain', 'San Fernando', 'Arima', 'Chaguanas'], BAH: ['Nassau', 'Freeport', 'Grand Bahama'], LCA: ['Castries', 'Gros Islet', 'Vieux Fort'],
    DOM: ['Santo Domingo', 'Santiago', 'La Romana', 'San Pedro de Macorís'], CUB: ['Havana', 'Santiago de Cuba', 'Camagüey', 'Holguín'], MEX: ['Mexico City', 'Guadalajara', 'Monterrey', 'Puebla'],
    BRA: ['São Paulo', 'Rio de Janeiro', 'Belo Horizonte', 'Recife', 'Curitiba'], COL: ['Bogotá', 'Cali', 'Medellín', 'Barranquilla'], VEN: ['Caracas', 'Maracaibo', 'Valencia', 'Barquisimeto'],
    ECU: ['Quito', 'Guayaquil', 'Esmeraldas', 'Cuenca'], NGR: ['Lagos', 'Abuja', 'Port Harcourt', 'Ibadan', 'Benin City', 'Enugu'], GHA: ['Accra', 'Kumasi', 'Cape Coast', 'Tamale'],
    CIV: ['Abidjan', 'Bouaké', 'Yamoussoukro', 'San-Pédro'], RSA: ['Johannesburg', 'Pretoria', 'Cape Town', 'Durban', 'Bloemfontein', 'Potchefstroom'], BOT: ['Gaborone', 'Francistown', 'Maun', 'Mochudi'],
    KEN: ['Nairobi', 'Eldoret', 'Mombasa', 'Kisumu'], ZAM: ['Lusaka', 'Kitwe', 'Ndola', 'Kabwe'], FRA: ['Paris', 'Lyon', 'Marseille', 'Bordeaux', 'Pointe-à-Pitre', 'Lille'],
    GER: ['Berlin', 'Munich', 'Hamburg', 'Cologne', 'Leverkusen', 'Mannheim'], ITA: ['Rome', 'Milan', 'Turin', 'Naples', 'Padua', 'Brescia'], NED: ['Amsterdam', 'Rotterdam', 'Utrecht', 'Amersfoort', 'Eindhoven'],
    BEL: ['Brussels', 'Antwerp', 'Ghent', 'Liège'], ESP: ['Madrid', 'Barcelona', 'Valencia', 'Seville', 'Málaga'], POL: ['Warsaw', 'Kraków', 'Wrocław', 'Gdańsk', 'Poznań'],
    NOR: ['Oslo', 'Bergen', 'Trondheim', 'Ulsteinvik'], SWE: ['Stockholm', 'Gothenburg', 'Malmö', 'Uppsala'], SUI: ['Zurich', 'Bern', 'Geneva', 'Lausanne', 'Basel'],
    IRL: ['Dublin', 'Cork', 'Limerick', 'Galway'], POR: ['Lisbon', 'Porto', 'Coimbra', 'Braga'], CZE: ['Prague', 'Brno', 'Ostrava', 'Plzeň'], UKR: ['Kyiv', 'Kharkiv', 'Lviv', 'Dnipro', 'Odesa'],
    TUR: ['Istanbul', 'Ankara', 'Izmir', 'Bursa'], JPN: ['Tokyo', 'Osaka', 'Nagoya', 'Fukuoka', 'Sapporo'], CHN: ['Beijing', 'Shanghai', 'Guangzhou', 'Chengdu', 'Zhaoqing', 'Wuhan'],
    KOR: ['Seoul', 'Busan', 'Daegu', 'Incheon'], IND: ['Delhi', 'Mumbai', 'Bengaluru', 'Chennai', 'Kochi', 'Bhubaneswar'], QAT: ['Doha', 'Al Rayyan', 'Al Wakrah'],
    KSA: ['Riyadh', 'Jeddah', 'Dammam'], BRN: ['Manama', 'Riffa', 'Muharraq'], AUS: ['Sydney', 'Melbourne', 'Brisbane', 'Perth', 'Adelaide', 'Gold Coast'], NZL: ['Auckland', 'Wellington', 'Christchurch', 'Hamilton'],
  };
})(typeof window !== 'undefined' ? window : globalThis);
