/* ---------- better names for the real map's regions (since v149) ----------
   The stored regions (regiondata.ts, drawn from Natural Earth) are named after their province, and a province cut into several regions
   gave names like "Western Arkhangelsk III" or, for Iceland, plain "Western" and "Southern". Here such names are swapped for the real
   place each region covers: its historic land, its chief town or its valley, picked from where the region lies. A few far-off or foreign
   spellings are also given their usual English name. Keyed by the stored map ('europe' draws both Europe maps), then the stored name. */
export const NAME_FIX: Record<string, Record<string, string>> = {
  europe: {
    // Iceland and Greenland
    'Western':'Vesturland', 'Southern':'Suðurland', 'Northwestern':'Norðurland Vestra', 'Northeastern':'Norðurland Eystra',
    'Sermersooq':'Scoresby Sound', 'Sermersooq II':'Blosseville Coast',
    // Norway
    'Eastern Finnmark':'Varanger', 'Western Finnmark':'Alta', 'Northern Finnmark':'Tana', 'South-western Finnmark':'Kautokeino',
    'Troms':'Senja', 'Western Troms':'Tromsø', 'Eastern Troms':'Nordreisa',
    'Nordland':'Vesterålen', 'North-eastern Nordland':'Salten', 'South-western Nordland':'Helgeland',
    // Sweden
    'Western Norrbotten':'Arjeplog', 'Eastern Norrbotten':'Kalix', 'Northern Norrbotten':'Kiruna', 'Southern Norrbotten':'Arvidsjaur',
    'Eastern Norrbotten II':'Pajala', 'North-western Norrbotten':'Abisko', 'South-eastern Norrbotten':'Jokkmokk',
    'Western Västerbotten':'Tärnaby', 'Eastern Västerbotten':'Skellefteå', 'South-eastern Västerbotten':'Lycksele', 'Western Västerbotten II':'Storuman',
    'North-eastern Jämtland':'Strömsund', 'Southern Jämtland':'Härjedalen', 'Western Jämtland':'Åre',
    'North-western Dalarna':'Särna', 'South-eastern Dalarna':'Falun',
    // Finland
    'Western Lapland':'Enontekiö', 'South-eastern Lapland':'Salla', 'Northern Lapland':'Inari', 'South-western Lapland':'Rovaniemi',
    'Western Lapland II':'Kittilä', 'South-eastern Lapland II':'Sodankylä', 'North-eastern Lapland':'Nellim',
    'North-eastern Northern Ostrobothnia':'Kuusamo', 'South-western Northern Ostrobothnia':'Oulu',
    // Murmansk and Karelia
    'Eastern Murmansk':'Ponoy', 'Western Murmansk':'Pasvik', 'South-eastern Murmansk':'Umba', 'North-western Murmansk':'Murmansk',
    'Eastern Murmansk II':'Lovozero', 'Western Murmansk II':'Kovdor', 'South-eastern Murmansk II':'Varzuga', 'Western Murmansk III':'Kandalaksha',
    'Northern Murmansk':'Teriberka', 'North-western Murmansk II':'Pechenga', 'Eastern Murmansk III':'Iokanga',
    'North-western Karelia':'Kalevala', 'South-eastern Karelia':'Pudozh', 'South-western Karelia':'Suojärvi', 'Northern Karelia':'Kem',
    'Southern Karelia':'Medvezhyegorsk', 'North-western Karelia II':'Kostomuksha', 'Northern Karelia II':'Loukhi', 'Eastern Karelia':'Segezha',
    'Western Karelia':'Muyezersky', 'Southern Karelia II':'Petrozavodsk',
    // the Russian north
    'Nenets':'Kolguyev', 'Western Nenets':'Nes', 'Eastern Nenets':'Indiga', 'Southern Nenets':'Oma', 'North-western Nenets':'Kanin Peninsula',
    'Northern Komi':'Ust-Tsilma', 'Southern Komi':'Priluzye', 'North-western Komi':'Udora', 'South-eastern Komi':'Syktyvkar',
    'Western Komi':'Usogorsk', 'Northern Komi II':'Koslan',
    'Eastern Arkhangelsk':'Upper Mezen', 'Western Arkhangelsk':'Onega', 'Southern Arkhangelsk':'Ustya', 'Northern Arkhangelsk':'Kuloy',
    'South-eastern Arkhangelsk':'Kotlas', 'South-western Arkhangelsk':'Kargopol', 'Eastern Arkhangelsk II':'Karpogory',
    'Western Arkhangelsk II':'Yemetsk', 'North-eastern Arkhangelsk':'Pyoza', 'North-western Arkhangelsk':'Arkhangelsk',
    'South-eastern Arkhangelsk II':'Verkhnyaya Toyma', 'Western Arkhangelsk III':'Kenozero', 'South-eastern Arkhangelsk III':'Bereznik',
    'South-western Arkhangelsk II':'Velsk', 'Northern Arkhangelsk II':'Pinega', 'Western Arkhangelsk IV':'Onega Peninsula',
    'Eastern Arkhangelsk III':'Yarensk', 'North-eastern Arkhangelsk II':'Mezen', 'North-eastern Arkhangelsk III':'Leshukonskoye',
    'Western Arkhangelsk V':'Severodvinsk',
    'Eastern Vologda':'Veliky Ustyug', 'Western Vologda':'Babayevo', 'Southern Vologda':'Vologda', 'Western Vologda II':'Vytegra',
    'Eastern Vologda II':'Totma', 'Western Vologda III':'Cherepovets', 'Eastern Vologda III':'Nikolsk', 'North-western Vologda':'Kharovsk',
    'Eastern Leningrad':'Svir', 'South-western Leningrad':'Ingria', 'South-eastern Leningrad':'Volkhov', 'North-western Leningrad':'Karelian Isthmus',
    'Eastern Northwestern':'Borovichi', 'South-western Northwestern':'Staraya Russa', 'North-eastern Northwestern':'Novgorod',
    'Northern Pskov':'Pskov', 'South-eastern Pskov':'Velikiye Luki', 'South-western Pskov':'Opochka',
    // central Russia and the Volga
    'South-eastern Kirov':'Nolinsk', 'North-western Kirov':'Luza', 'South-western Kirov':'Yaransk', 'Eastern Kirov':'Vyatka', 'North-western Kirov II':'Kotelnich',
    'Eastern Kostroma':'Vokhma', 'Western Kostroma':'Galich', 'Southern Kostroma':'Makaryev',
    'North-eastern Yaroslavl':'Danilov', 'South-western Yaroslavl':'Uglich',
    'Western Tver':'Toropets', 'Eastern Tver':'Bezhetsk', 'Northern Tver':'Vyshny Volochyok', 'Southern Tver':'Rzhev',
    'North-eastern Nizhny Novgorod':'Vetluga', 'South-western Nizhny Novgorod':'Arzamas', 'Southern Nizhny Novgorod':'Sergach',
    'Northern Nizhny Novgorod':'Nizhny Novgorod',
    'South-eastern Moscow':'Kolomna', 'North-western Moscow':'Moscow',
    'Volga':'Mari El', 'Western Volga':'Kazan', 'Eastern Volga':'Chistopol', 'Southern Volga':'Samara', 'Northern Volga':'Dimitrovgrad',
    'Volga II':'Kabardino-Balkaria',
    'North-eastern Smolensk':'Vyazma', 'Western Smolensk':'Smolensk', 'Southern Smolensk':'Roslavl',
    'Eastern Ryazan':'Kasimov', 'Western Ryazan':'Ryazan',
    'Western Penza':'Nizhny Lomov', 'Eastern Penza':'Penza',
    'Western Saratov':'Balashov', 'Eastern Saratov':'Ozinki', 'North-eastern Saratov':'Balakovo', 'South-eastern Saratov':'Novouzensk',
    'Western Saratov II':'Saratov',
    'Eastern Voronezh':'Buturlinovka', 'Western Voronezh':'Voronezh',
    'Eastern Volgograd':'Pallasovka', 'South-western Volgograd':'Kalach-na-Donu', 'North-western Volgograd':'Mikhaylovka',
    'South-eastern Volgograd':'Volgograd', 'Northern Volgograd':'Kamyshin',
    'Northern Rostov':'Millerovo', 'South-eastern Rostov':'Salsk', 'South-western Rostov':'Rostov-on-Don', 'North-western Rostov':'Belaya Kalitva',
    'North-western Astrakhan':'Akhtubinsk', 'South-eastern Astrakhan':'Astrakhan',
    'Western Kalmykia':'Elista', 'South-eastern Kalmykia':'Black Lands', 'Northern Kalmykia':'Sarpa',
    'Western Krasnodar':'Krasnodar', 'South-eastern Krasnodar':'Maykop', 'Northern Krasnodar':'Tikhoretsk',
    'Western Stavropol':'Stavropol', 'South-eastern Stavropol':'Budyonnovsk', 'Northern Stavropol':'Blagodarny',
    'Northern Dagestan':'Nogai Steppe', 'Southern Dagestan':'Makhachkala',
    'North-eastern West Kazakhstan':'Oral', 'South-western West Kazakhstan':'Bokey Orda', 'South-eastern West Kazakhstan':'Zhalpaktal',
    'Western West Kazakhstan':'Kaztalovka',
    // Belarus
    'Western Vitebsk':'Polotsk', 'Eastern Vitebsk':'Vitebsk', 'Northern Minsk':'Minsk', 'Southern Minsk':'Slutsk',
    'Western Gomel':'Mazyr', 'Eastern Gomel':'Gomel', 'Mahilioŭ':'Mogilev',
    // Britain and Ireland
    'West':'Connacht', 'Border':'Donegal', 'East':'East Anglia', 'South-West':'Munster', 'South West':'West Country',
    'Meath':'Leinster', 'Cambridgeshire':'Home Counties', 'Shropshire':'West Midlands', 'Yorkshire and the Humber':'Yorkshire',
    // Germany, Austria and the Alps
    'Western Lower Saxony':'Oldenburg', 'Eastern Lower Saxony':'Hanover',
    'North-western Bavaria':'Franconia', 'Southern Bavaria':'Upper Bavaria', 'Eastern Bavaria':'Lower Bavaria',
    'Western Tyrol':'Tyrol', 'Eastern Tyrol':'Salzburg', 'Kočevje':'Carniola', 'Perugia':'Umbria',
    // France
    'Grand Est':'Lorraine', 'Grand Est II':'Alsace', 'Bourgogne-Franche-Comté':'Franche-Comté',
    'Auvergne-Rhône-Alpes':'Bourbonnais', 'Auvergne-Rhône-Alpes II':'Savoy', 'Auvergne-Rhône-Alpes III':'Auvergne',
    'Nouvelle-Aquitaine':'Poitou', 'Nouvelle-Aquitaine II':'Limousin', 'Nouvelle-Aquitaine III':'Périgord',
    'Occitanie':'Rouergue', 'Occitanie II':'Languedoc', 'Occitanie III':'Gascony',
    'Normandie':'Normandy', 'Bretagne':'Brittany',
    // Iberia and Italy
    'Cataluña':'Catalonia', 'Valenciana':'Valencia', 'Andalucía':'Andalusia', 'Community of Madrid':'Madrid',
    'Toscana':'Tuscany', 'Sardegna':'Sardinia',
    // Greece
    'Centre Macedonia':'Central Macedonia', 'Thessalia':'Thessaly', 'Peloponnisos':'Peloponnese',
    // North Africa and the Near East
    'Northern Oriental':'Oujda', 'Southern Oriental':'Figuig', 'Northern Meknès-Tafilalet':'Middle Atlas', 'Southern Meknès-Tafilalet':'Tafilalet',
    'Western Suss-Massa-Draa':'Souss', 'Eastern Suss-Massa-Draa':'Drâa', 'Fès-méknas-boulmane':'Fès', 'Taza-Al Hoceïma-Taounate':'Rif',
    'Tangier-Tetouan':'Tangier', 'Marrakesh-Tensift-El Haouz':'Marrakesh', 'Chaouia-Ouardigha':'Chaouia', 'Tadla-Azilal':'Tadla',
    'Guelmim-Es Semara':'Guelmim',
    'Western Ouargla':'Ouargla', 'Eastern Ouargla':'Grand Erg Oriental', 'South-western Béchar':'Tabelbala', 'North-eastern Béchar':'Béni Abbès',
    'Murqub':'Tripoli', 'Al Qubbah':'Jebel Akhdar', 'Beheira':'Nile Delta', 'Suez':'Cairo',
    'Rif Dimashq':'Damascus', 'Southern II':'Dead Sea', 'Iraq':'Babil',
    'South-western Al Anbar':'Rutba', 'North-eastern Al Anbar':'Haditha', 'Northern Al Muthanna':'Samawah', 'Southern Al Muthanna':'Al-Salman',
    'Southern Khuzestan':'Ahvaz', 'Northern Khuzestan':'Shushtar',
    'South-eastern Northern Borders':'Rafha', 'North-western Northern Borders':'Arar',
    'South-western Al-Jowf':'Tabuk', 'Eastern Al-Jowf':'Sakakah', 'North-western Al-Jowf':'Wadi Sirhan',
  },
};
