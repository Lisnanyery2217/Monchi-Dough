/* Monchi - datos compartidos entre la tienda (index.html) y el panel (admin.html).
   Ambas páginas leen y escriben las MISMAS claves de localStorage (molchi_*), por eso
   lo que se cambia en el panel se ve en la tienda y los pedidos de la tienda aparecen en el panel.
   Prototipo front-end: para uso real hace falta un servidor con base de datos. */
const $ = (s, root=document) => root.querySelector(s);
const $$ = (s, root=document) => [...root.querySelectorAll(s)];
const money = n => new Intl.NumberFormat('es-DO',{style:'currency',currency:'DOP',maximumFractionDigits:2}).format(Number(n)||0);
const escapeHTML = s => String(s ?? '').replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const initialProducts = [
 {id:1,name:'Pan campesino',category:'Panes',price:85,stock:24,description:'Corteza doradita y miga suave, ideal para compartir.',tag:'Favorito',emoji:'🍞',image:'https://images.unsplash.com/photo-1723475762965-7e4fe36ec085?auto=format&fit=crop&w=700&q=80',featured:1,active:true},
 {id:2,name:'Croissant de mantequilla',category:'Croissants',price:95,stock:18,description:'Hojaldrado, delicado y recién horneado.',tag:'Más vendido',emoji:'🥐',image:'https://images.unsplash.com/photo-1555507036-ab1f4038808a?auto=format&fit=crop&w=700&q=80',featured:2,active:true},
 {id:3,name:'Bizcocho de vainilla',category:'Bizcochos',price:450,stock:8,description:'Esponjoso y suave, perfecto para celebrar.',tag:'Especial',emoji:'🍰',image:'https://images.unsplash.com/photo-1578985545062-69928b1d9587?auto=format&fit=crop&w=700&q=80',featured:3,active:true},
 {id:4,name:'Galletas con chispas',category:'Galletas',price:55,stock:30,description:'Crujientes por fuera, suaves por dentro.',tag:'Favorito',emoji:'🍪',image:'https://images.unsplash.com/photo-1499636136210-6f4ee915583e?auto=format&fit=crop&w=700&q=80',featured:4,active:true},
 {id:5,name:'Dona glaseada',category:'Dulces',price:65,stock:16,description:'Dulce, tierna y cubierta con glaseado.',tag:'Dulce antojo',emoji:'🍩',image:'https://images.unsplash.com/photo-1486888003044-2d3c1023ff81?auto=format&fit=crop&w=700&q=80',featured:5,active:true},
 {id:6,name:'Muffin de chocolate',category:'Dulces',price:75,stock:12,description:'Chocolate intenso en cada bocado.',tag:'Nuevo',emoji:'🧁',image:'https://images.unsplash.com/photo-1472073818961-c5665e88ef83?auto=format&fit=crop&w=700&q=80',featured:6,active:true},
 {id:7,name:'Pan de agua',category:'Panes',price:20,stock:45,description:'El clásico dominicano para cualquier comida.',tag:'Clásico',emoji:'🥖',image:'https://images.unsplash.com/photo-1549931319-a545dcf3bc73?auto=format&fit=crop&w=700&q=80',featured:7,active:true},
 {id:9,name:'Brownie de chocolate',category:'Dulces',price:90,stock:14,description:'Centro húmedo con sabor profundo a cacao.',tag:'Favorito',emoji:'🍫',image:'https://images.unsplash.com/photo-1606313564200-e75d5e30476c?auto=format&fit=crop&w=700&q=80',featured:9,active:true},
 {id:10,name:'Galletas de mantequilla',category:'Galletas',price:45,stock:25,description:'Galletitas delicadas para acompañar el café.',tag:'Casero',emoji:'🍪',image:'https://images.unsplash.com/photo-1509365465985-25d11c17e812?auto=format&fit=crop&w=700&q=80',featured:10,active:true},
 {id:11,name:'Croissant de chocolate',category:'Croissants',price:125,stock:9,description:'Hojaldre dorado con un delicioso relleno.',tag:'Especial',emoji:'🥐',image:'https://images.unsplash.com/photo-1623334044303-241021148842?auto=format&fit=crop&w=700&q=80',featured:11,active:true},
 {id:12,name:'Bizcocho de zanahoria',category:'Bizcochos',price:390,stock:6,description:'Especiado, húmedo y con un toque cremoso.',tag:'De la casa',emoji:'🍰',image:'https://images.unsplash.com/photo-1621303837174-89787a7d4729?auto=format&fit=crop&w=700&q=80',featured:12,active:true},
 {id:13,name:'Empanada de pollo y queso',category:'Empanadas',price:125,stock:99,description:'Empanada horneada rellena de pollo desmenuzado y queso derretido.',tag:'Horneada',emoji:'🥟',image:'img/emp_pollo.jpg',featured:-3,active:true,seed:1},
 {id:14,name:'Empanada de pizza',category:'Empanadas',price:125,stock:99,description:'Empanada horneada con salsa de pizza y queso derretido.',tag:'Horneada',emoji:'🥟',image:'img/emp_pizza.jpg',featured:-2,active:true,seed:1},
 {id:15,name:'Empanada de jamón y queso',category:'Empanadas',price:125,stock:99,description:'Empanada horneada con jamón y queso cremoso.',tag:'Horneada',emoji:'🥟',image:'img/emp_jamon.jpg',featured:-1,active:true,seed:1},
 {id:16,name:'Empanada de tres quesos',category:'Empanadas',price:125,stock:99,description:'Empanada horneada con una mezcla cremosa de tres quesos.',tag:'Horneada',emoji:'🥟',image:'img/emp_quesos.jpg',featured:0,active:true,seed:1},
 {id:17,name:'Ice Coffee',category:'Bebidas',price:225,stock:30,description:'Café frío con crema batida. Elige sabor: caramelo o chocolate.',tag:'Nuevo',emoji:'☕',image:'img/bebida_frappe.png',featured:0.1,active:true,seed:1,flavorLabel:'Sabor',flavorOptions:['Caramelo','Chocolate']},
 {id:19,name:'Batido de fresa',category:'Bebidas',price:150,stock:30,description:'Batido natural de fresa. Precio base sin leche; con leche suma RD$50.',tag:'Natural',emoji:'🍓',image:'img/bebida_batidos.png',featured:0.2,active:true,seed:1,flavorOptions:[],addonOptions:[],optionGroups:[{name:'Leche',choices:['Sin leche','Con leche']}],choicePrices:{'Con leche':50}},
 /* ===== Productos nuevos (seed 2): bebidas, churros, cinnamon rolls, donas, cheesecake y choco flan ===== */
 /* Bebidas */
 {id:20,name:'Café latte',category:'Bebidas',price:150,stock:30,description:'Espresso con leche vaporizada y una capa suave de espuma.',tag:'Nuevo',emoji:'☕',image:'img/p_bebida_latte.svg',featured:0.3,active:true,seed:2,flavorOptions:[],addonOptions:['Shot extra de café','Sirope de vainilla','Sirope de caramelo','Crema batida'],optionGroups:[{name:'Tamaño',choices:['Mediano','Grande']},{name:'Azúcar',choices:['Normal','Poca azúcar','Sin azúcar']},{name:'Leche',choices:['Leche entera','Leche deslactosada','Leche de almendras']}],choicePrices:{'Grande':40}},
 {id:21,name:'Capuchino',category:'Bebidas',price:160,stock:30,description:'Espresso, leche caliente y mucha espuma cremosa con cacao.',tag:'Clásico',emoji:'☕',image:'img/p_bebida_capuchino.svg',featured:0.4,active:true,seed:2,flavorOptions:[],addonOptions:['Shot extra de café','Canela en polvo','Sirope de vainilla','Crema batida'],optionGroups:[{name:'Tamaño',choices:['Mediano','Grande']},{name:'Azúcar',choices:['Normal','Poca azúcar','Sin azúcar']},{name:'Leche',choices:['Leche entera','Leche deslactosada','Leche de almendras']}],choicePrices:{'Grande':40}},
 {id:22,name:'Chocolate caliente',category:'Bebidas',price:140,stock:30,description:'Chocolate cremoso y bien caliente, coronado con malvaviscos.',tag:'Favorito',emoji:'🍫',image:'img/f_bebida_chocolate_caliente.jpg',featured:0.5,active:true,seed:2,flavorOptions:[],addonOptions:['Malvaviscos extra','Crema batida','Salsa de chocolate','Canela en polvo'],optionGroups:[{name:'Tamaño',choices:['Mediano','Grande']},{name:'Azúcar',choices:['Normal','Poca azúcar']},{name:'Leche',choices:['Leche entera','Leche deslactosada','Leche de almendras']}],choicePrices:{'Grande':40}},
 {id:23,name:'Malteada de Oreo',category:'Bebidas',price:240,stock:25,description:'Malteada helada de galleta Oreo con crema batida y trocitos de galleta.',tag:'Nuevo',emoji:'🥤',image:'img/f_bebida_malteada_oreo.jpg',featured:0.6,active:true,seed:2,flavorOptions:[],addonOptions:['Crema batida extra','Salsa de chocolate','Trocitos de Oreo'],optionGroups:[{name:'Leche',choices:['Leche entera','Leche deslactosada','Leche de almendras']},{name:'Hielo',choices:['Hielo normal','Poco hielo']}],choicePrices:{}},
 /* Churros */
 {id:24,name:'Churros de canela',category:'Churros',price:110,stock:30,description:'Churros crujientes con azúcar y canela. Porción de 4 unidades.',tag:'Clásico',emoji:'🥖',image:'img/f_churros_canela.jpg',featured:13,active:true,seed:2,flavorOptions:[],addonOptions:['Salsa de chocolate extra','Dulce de leche extra','Helado de vainilla','Crema batida'],optionGroups:[{name:'Porción',choices:['4 churros','8 churros']},{name:'Salsa para mojar',choices:['Chocolate','Dulce de leche','Sin salsa']}],choicePrices:{'8 churros':100}},
 {id:25,name:'Churros de chocolate',category:'Churros',price:130,stock:30,description:'Churros bañados en chocolate oscuro. Porción de 4 unidades.',tag:'Favorito',emoji:'🍫',image:'img/f_churros_chocolate.jpg',featured:14,active:true,seed:2,flavorOptions:[],addonOptions:['Salsa de chocolate extra','Chispas de chocolate','Helado de vainilla','Crema batida'],optionGroups:[{name:'Porción',choices:['4 churros','8 churros']},{name:'Salsa para mojar',choices:['Chocolate','Dulce de leche','Sin salsa']}],choicePrices:{'8 churros':120}},
 {id:26,name:'Churros de dulce de leche',category:'Churros',price:130,stock:30,description:'Churros con dulce de leche cremoso por encima. Porción de 4 unidades.',tag:'Dulce antojo',emoji:'🍮',image:'img/f_churros_dulce_leche.jpg',featured:15,active:true,seed:2,flavorOptions:[],addonOptions:['Dulce de leche extra','Salsa de chocolate extra','Helado de vainilla','Crema batida'],optionGroups:[{name:'Porción',choices:['4 churros','8 churros']},{name:'Salsa para mojar',choices:['Dulce de leche','Chocolate','Sin salsa']}],choicePrices:{'8 churros':120}},
 {id:27,name:'Churros de fresa con crema',category:'Churros',price:150,stock:25,description:'Churros con cobertura de fresa, crema y fresa fresca. Porción de 4 unidades.',tag:'Nuevo',emoji:'🍓',image:'img/f_churros_fresa.jpg',featured:16,active:true,seed:2,flavorOptions:[],addonOptions:['Fresas frescas extra','Crema batida extra','Salsa de chocolate','Helado de vainilla'],optionGroups:[{name:'Porción',choices:['4 churros','8 churros']},{name:'Salsa para mojar',choices:['Fresa','Chocolate','Sin salsa']}],choicePrices:{'8 churros':130}},
 /* Cinnamon rolls */
 {id:28,name:'Cinnamon roll clásico',category:'Cinnamon Rolls',price:190,stock:20,description:'Suave, esponjoso y con glaseado de queso crema.',tag:'Clásico',emoji:'🥮',image:'img/f_roll_clasico.jpg',featured:17,active:true,seed:2,flavorOptions:[],addonOptions:['Glaseado extra','Nueces','Canela extra','Helado de vainilla'],optionGroups:[{name:'Calentado',choices:['Al natural','Calentado']}],choicePrices:{}},
 {id:29,name:'Cinnamon roll de Biscoff',category:'Cinnamon Rolls',price:240,stock:15,description:'Con crema de galleta Biscoff, migas de galleta y una galleta encima.',tag:'Más vendido',emoji:'🥮',image:'img/f_roll_biscoff.jpg',featured:18,active:true,seed:2,flavorOptions:[],addonOptions:['Crema de Biscoff extra','Galleta Biscoff extra','Helado de vainilla'],optionGroups:[{name:'Calentado',choices:['Al natural','Calentado']}],choicePrices:{}},
 {id:30,name:'Cinnamon roll de pistacho',category:'Cinnamon Rolls',price:260,stock:15,description:'Cubierto con crema de pistacho y pistachos triturados.',tag:'Especial',emoji:'🥮',image:'img/f_roll_pistacho.jpg',featured:19,active:true,seed:2,flavorOptions:[],addonOptions:['Crema de pistacho extra','Pistachos extra','Helado de vainilla'],optionGroups:[{name:'Calentado',choices:['Al natural','Calentado']}],choicePrices:{}},
 {id:31,name:'Cinnamon roll de chocolate',category:'Cinnamon Rolls',price:220,stock:15,description:'Con salsa de chocolate y chispas de chocolate.',tag:'Favorito',emoji:'🥮',image:'img/f_roll_chocolate.jpg',featured:20,active:true,seed:2,flavorOptions:[],addonOptions:['Salsa de chocolate extra','Chispas de chocolate extra','Helado de vainilla'],optionGroups:[{name:'Calentado',choices:['Al natural','Calentado']}],choicePrices:{}},
 /* Donas */
 {id:32,name:'Dona de chocolate',category:'Donas',price:70,stock:24,description:'Cubierta de chocolate con chispas de colores.',tag:'Favorito',emoji:'🍩',image:'img/f_dona_chocolate.jpg',featured:21,active:true,seed:2,flavorOptions:[]},
 {id:33,name:'Dona de fresa',category:'Donas',price:70,stock:24,description:'Glaseado rosado de fresa con chispas blancas.',tag:'Dulce antojo',emoji:'🍩',image:'img/f_dona_fresa.jpg',featured:22,active:true,seed:2,flavorOptions:[]},
 {id:34,name:'Dona red velvet',category:'Donas',price:85,stock:18,description:'Masa red velvet con glaseado de queso crema.',tag:'Especial',emoji:'🍩',image:'img/f_dona_redvelvet.jpg',featured:23,active:true,seed:2,flavorOptions:[]},
 {id:35,name:'Dona de caramelo',category:'Donas',price:75,stock:24,description:'Glaseado de caramelo con hilos de caramelo oscuro.',tag:'Nuevo',emoji:'🍩',image:'img/f_dona_caramelo.jpg',featured:24,active:true,seed:2,flavorOptions:[]},
 {id:36,name:'Dona de vainilla con chispas',category:'Donas',price:70,stock:24,description:'Glaseado de vainilla y chispas de colores.',tag:'Clásico',emoji:'🍩',image:'img/f_dona_vainilla.jpg',featured:25,active:true,seed:2,flavorOptions:[]},
 /* Cheesecake */
 {id:37,name:'Cheesecake clásico',category:'Cheesecake',price:220,stock:12,description:'Porción cremosa sobre base de galleta.',tag:'Clásico',emoji:'🍰',image:'img/p_cheesecake_clasico.svg',featured:26,active:true,seed:2,flavorOptions:[],addonOptions:['Salsa de fresa','Salsa de chocolate','Crema batida','Galleta triturada'],optionGroups:[{name:'Presentación',choices:['Porción en plato','Para llevar en caja']}],choicePrices:{}},
 {id:38,name:'Cheesecake de fresa',category:'Cheesecake',price:240,stock:12,description:'Cheesecake con cobertura de fresa y fresa fresca.',tag:'Favorito',emoji:'🍰',image:'img/f_cheesecake_fresa.jpg',featured:27,active:true,seed:2,flavorOptions:[],addonOptions:['Salsa de fresa extra','Crema batida','Galleta triturada'],optionGroups:[{name:'Presentación',choices:['Porción en plato','Para llevar en caja']}],choicePrices:{}},
 {id:39,name:'Cheesecake de Oreo',category:'Cheesecake',price:240,stock:12,description:'Cheesecake con galleta Oreo triturada y una galleta encima.',tag:'Nuevo',emoji:'🍰',image:'img/f_cheesecake_oreo.jpg',featured:28,active:true,seed:2,flavorOptions:[],addonOptions:['Trocitos de Oreo extra','Salsa de chocolate','Crema batida'],optionGroups:[{name:'Presentación',choices:['Porción en plato','Para llevar en caja']}],choicePrices:{}},
 {id:40,name:'Cheesecake de chinola',category:'Cheesecake',price:250,stock:10,description:'Cheesecake con cobertura de chinola, fresca y ligeramente ácida.',tag:'Especial',emoji:'🍰',image:'img/f_cheesecake_chinola.jpg',featured:29,active:true,seed:2,flavorOptions:[],addonOptions:['Salsa de chinola extra','Crema batida','Galleta triturada'],optionGroups:[{name:'Presentación',choices:['Porción en plato','Para llevar en caja']}],choicePrices:{}},
 /* Choco flan */
 {id:41,name:'Choco flan',category:'Postres',price:180,stock:15,description:'Bizcocho de chocolate y flan cremoso con caramelo, también llamado impossible cake.',tag:'De la casa',emoji:'🍮',image:'img/f_choco_flan.jpg',featured:30,active:true,seed:2,flavorOptions:[],addonOptions:['Crema batida','Dulce de leche extra','Cereza'],optionGroups:[{name:'Tamaño',choices:['Porción individual','Flan completo']}],choicePrices:{'Flan completo':600}}
];

const categoryImages = {
  Empanadas:'img/emp_pollo.jpg',
  Panes:'https://images.unsplash.com/photo-1723475762965-7e4fe36ec085?auto=format&fit=crop&w=500&q=80',
  Dulces:'https://images.unsplash.com/photo-1486888003044-2d3c1023ff81?auto=format&fit=crop&w=500&q=80',
  Bizcochos:'https://images.unsplash.com/photo-1578985545062-69928b1d9587?auto=format&fit=crop&w=500&q=80',
  Galletas:'https://images.unsplash.com/photo-1499636136210-6f4ee915583e?auto=format&fit=crop&w=500&q=80',
  Croissants:'https://images.unsplash.com/photo-1555507036-ab1f4038808a?auto=format&fit=crop&w=500&q=80',
  Bebidas:'https://images.unsplash.com/photo-1461023058943-07fcbe16d735?auto=format&fit=crop&w=500&q=80',
  Churros:'img/f_churros_chocolate.jpg',
  'Cinnamon Rolls':'img/f_roll_biscoff.jpg',
  Donas:'img/f_dona_chocolate.jpg',
  Cheesecake:'img/f_cheesecake_fresa.jpg',
  Postres:'img/f_choco_flan.jpg'
};
const initialCategories = [
  {name:'Empanadas',emoji:'🥟',image:categoryImages.Empanadas,description:'Horneadas, no fritas',active:true},
  {name:'Bebidas',emoji:'☕',image:categoryImages.Bebidas,description:'El acompañante ideal',active:true},
  {name:'Churros',emoji:'🥖',image:categoryImages.Churros,description:'Crujientes y calientitos',active:true,seed:2},
  {name:'Cinnamon Rolls',emoji:'🥮',image:categoryImages['Cinnamon Rolls'],description:'Suaves y glaseados',active:true,seed:2},
  {name:'Donas',emoji:'🍩',image:categoryImages.Donas,description:'De muchos sabores',active:true,seed:2},
  {name:'Cheesecake',emoji:'🍰',image:categoryImages.Cheesecake,description:'Cremoso en cada porción',active:true,seed:2},
  {name:'Postres',emoji:'🍮',image:categoryImages.Postres,description:'Choco flan y más',active:true,seed:2},
  {name:'Panes',emoji:'🍞',image:categoryImages.Panes,description:'Clásicos recién hechos',active:true},
  {name:'Dulces',emoji:'🧁',image:categoryImages.Dulces,description:'Un antojo especial',active:true},
  {name:'Bizcochos',emoji:'🍰',image:categoryImages.Bizcochos,description:'Para celebrar',active:true},
  {name:'Galletas',emoji:'🍪',image:categoryImages.Galletas,description:'Pequeños placeres',active:true},
  {name:'Croissants',emoji:'🥐',image:categoryImages.Croissants,description:'Hojaldre delicioso',active:true},
];

/* ===== Almacenamiento ===== */
function load(key, fallback){try{const v=JSON.parse(localStorage.getItem(key));return v??fallback}catch{return fallback}}
function save(key, value){try{localStorage.setItem(key,JSON.stringify(value));return true}catch(e){console.warn('No se pudo guardar',key,e);return false}}
const SEED_VERSION=2; // sube este número cuando agregues productos/categorías nuevos al catálogo inicial
let products=[], categories=[], orders=[], customers=[];

/* Vuelve a leer los datos desde localStorage (sin migraciones). Se usa antes de cada cambio
   y cuando la otra página (tienda/panel) modifica algo, para no pisar datos más nuevos. */
function refreshData(){
  products=load('molchi_products',[]);
  categories=load('molchi_categories',[]);
  orders=load('molchi_orders',[]);
  customers=load('molchi_customers',[]);
}

/* Arranque: carga lo guardado y agrega lo nuevo del catálogo inicial una sola vez por versión. */
const PHOTO_UPDATES={'img/p_bebida_latte.svg':'img/cafe_latte_frio.webp','img/p_bebida_capuchino.svg':'img/capuchino_artesanal.webp','img/p_cheesecake_clasico.svg':'img/cheesecake_clasico.jpeg','img/p_choco_flan.svg': 'img/f_choco_flan.jpg', 'img/p_cheesecake_chinola.svg': 'img/f_cheesecake_chinola.jpg', 'img/p_cheesecake_oreo.svg': 'img/f_cheesecake_oreo.jpg', 'img/p_cheesecake_fresa.svg': 'img/f_cheesecake_fresa.jpg', 'img/p_dona_caramelo.svg': 'img/f_dona_caramelo.jpg', 'img/p_dona_vainilla.svg': 'img/f_dona_vainilla.jpg', 'img/p_dona_chocolate.svg': 'img/f_dona_chocolate.jpg', 'img/p_dona_fresa.svg': 'img/f_dona_fresa.jpg', 'img/p_dona_redvelvet.svg': 'img/f_dona_redvelvet.jpg', 'img/p_roll_chocolate.svg': 'img/f_roll_chocolate.jpg', 'img/p_roll_pistacho.svg': 'img/f_roll_pistacho.jpg', 'img/p_roll_biscoff.svg': 'img/f_roll_biscoff.jpg', 'img/p_roll_clasico.svg': 'img/f_roll_clasico.jpg', 'img/p_churros_fresa.svg': 'img/f_churros_fresa.jpg', 'img/p_churros_dulce_leche.svg': 'img/f_churros_dulce_leche.jpg', 'img/p_churros_chocolate.svg': 'img/f_churros_chocolate.jpg', 'img/p_churros_canela.svg': 'img/f_churros_canela.jpg', 'img/p_bebida_malteada_oreo.svg': 'img/f_bebida_malteada_oreo.jpg', 'img/p_bebida_chocolate_caliente.svg': 'img/f_bebida_chocolate_caliente.jpg'};
const oldPhotoIds={'photo-1585478259715-876acc5be8eb':'photo-1723475762965-7e4fe36ec085','photo-1757606406505-8f7dfe834719':'photo-1723475762965-7e4fe36ec085','photo-1607958996333-41aef7caefaa':'photo-1472073818961-c5665e88ef83','photo-1551024506-0a59c9e3a7c2':'photo-1486888003044-2d3c1023ff81'};
const fixPhoto=u=>{if(typeof u!=='string')return u;if(PHOTO_UPDATES[u])return PHOTO_UPDATES[u];for(const [o,n] of Object.entries(oldPhotoIds)) if(u.includes(o)) return u.replace(o,n);return u};
function initData(){
  const stored=load('molchi_products',null), storedCats=load('molchi_categories',null);
  products=Array.isArray(stored)&&stored.length?stored:JSON.parse(JSON.stringify(initialProducts));
  categories=Array.isArray(storedCats)&&storedCats.length?storedCats:JSON.parse(JSON.stringify(initialCategories));
  const seedV=Number(load('molchi_seed_v',0))||0;
  const fresh=!(Array.isArray(stored)&&stored.length);
  products=products.map(x=>({...x,image:fixPhoto(x.image)}));
  categories=categories.map(x=>({...x,image:fixPhoto(x.image)}));
  if(seedV<SEED_VERSION&&!fresh){
    /* Agrega los productos y categorías del catálogo inicial que aún no existan. */
    initialProducts.filter(p=>(p.seed||0)>seedV).forEach(p=>{
      if(products.some(x=>x.name===p.name)) return;
      const id=products.some(x=>x.id===p.id)?Math.max(0,...products.map(x=>x.id))+1:p.id;
      products.push({...p,id});
    });
    if(seedV<1){
      const removed=['Café frío','Frappé','Batido de zapote','Batido de mango','Batido de pitahaya','Batido de fresas','Batido de chinola'];
      products=products.filter(x=>!removed.includes(x.name));
    }
    initialCategories.filter(c=>(c.seed||0)>seedV||(seedV<1&&c.name==='Empanadas')).forEach(c=>{
      if(categories.some(x=>x.name===c.name)) return;
      const {seed,...cat}=c;
      /* las categorías nuevas se colocan justo después de Bebidas (y de las nuevas ya puestas) */
      let at=categories.findIndex(x=>x.name==='Bebidas');
      categories.forEach((x,i)=>{if(initialCategories.some(q=>q.seed===2&&q.name===x.name))at=Math.max(at,i)});
      categories.splice(at>=0?at+1:0,0,cat);
    });
    const e=categories.findIndex(c=>c.name==='Empanadas'),b=categories.findIndex(c=>c.name==='Bebidas');
    if(e>=0&&b>=0&&b!==e+1){const [bc]=categories.splice(b,1);categories.splice(categories.findIndex(c=>c.name==='Empanadas')+1,0,bc)}
    /* La dona glaseada pasa a la categoría Donas junto a las demás */
    products=products.map(x=>x.name==='Dona glaseada'&&x.category==='Dulces'?{...x,category:'Donas'}:x);
  } else if(fresh){
    products=products.map(x=>x.name==='Dona glaseada'&&x.category==='Dulces'?{...x,category:'Donas'}:x);
  }
  if(seedV<SEED_VERSION)save('molchi_seed_v',SEED_VERSION);
  save('molchi_products',products);save('molchi_categories',categories);
  orders=load('molchi_orders',[]);customers=load('molchi_customers',[]);
}
initData();
const categoriesForDisplay=()=>categories.filter(c=>c.active);

/* ===== Configuración del negocio (la edita el panel y la usa la tienda) ===== */
const DEFAULT_SETTINGS={name:'Monchi Dough Coffee & Bakery',phone:'1-849-763-8008',email:'hola@monchi.do',address:'San Pedro de Macorís',hours:'Lun–Sáb · 7:00 a. m. – 7:00 p. m.',deliveryFee:150};
const getSettings=()=>({...DEFAULT_SETTINGS,...load('molchi_settings',{})});
const deliveryFee=()=>{const n=Number(getSettings().deliveryFee);return Number.isFinite(n)&&n>=0?n:150};
function waLink(phone){let d=String(phone||'').replace(/\D/g,'');if(d.length===10)d='1'+d;if(d.length<11)d='18497638008';return 'https://wa.me/'+d+'?text=Hola%2C%20quiero%20hacer%20un%20pedido%20en%20Monchi%20Dough%20Coffee%20%26%20Bakery'}

/* ===== Ayudas de imágenes ===== */
const categoryFallbacks={Empanadas:'img/panaderia.svg',Panes:'img/pan.svg',Dulces:'img/dona.svg',Bizcochos:'img/bizcocho.svg',Galletas:'img/galleta.svg',Croissants:'img/croissant.svg',Bebidas:'img/cafe.svg',Churros:'img/p_churros_canela.svg','Cinnamon Rolls':'img/p_roll_clasico.svg',Donas:'img/dona.svg',Cheesecake:'img/p_cheesecake_clasico.svg',Postres:'img/p_choco_flan.svg'};
const categoryFallback=c=>categoryFallbacks[c.name]||'img/panaderia.svg';
const productFallback=p=>{const n=(p.name||'').toLowerCase();if(n.includes('dona'))return 'img/dona.svg';if(n.includes('muffin'))return 'img/muffin.svg';if(n.includes('brownie'))return 'img/brownie.svg';if(n.includes('agua')||n.includes('baguette'))return 'img/baguette.svg';return categoryFallbacks[p.category]||'img/panaderia.svg'};
const imgFail="if(!this.dataset.f){this.dataset.f=1;this.src=this.dataset.fb}";
const categoryImage=c=>c.image||categoryImages[c.name]||products.find(p=>p.category===c.name&&p.image)?.image||'';

/* ===== Ventanas emergentes y avisos (compartido) ===== */
function toast(msg){const el=$('#toast');if(!el)return;el.textContent=msg;el.classList.add('show');clearTimeout(toast.timer);toast.timer=setTimeout(()=>el.classList.remove('show'),2800)}
function openModal(id){$('#'+id).classList.remove('hidden');document.body.style.overflow='hidden'}
function closeModal(id){$('#'+id).classList.add('hidden');if(!$$('.modal-backdrop:not(.hidden)').length)document.body.style.overflow=''}
function bindModalClose(){
  $$('[data-close]').forEach(b=>b.addEventListener('click',()=>closeModal(b.dataset.close)));
  $$('.modal-backdrop').forEach(m=>m.addEventListener('click',e=>{if(e.target===m)closeModal(m.id)}));
}

/* ===== Personalización de TODOS los productos =====
   Cada producto usa su propia configuración (p.flavorOptions, p.addonOptions, p.optionGroups, p.noteLabel)
   y, si no tiene, se usa un perfil por defecto según su nombre o categoría. */
const sw=(a,b)=>[`Con ${a}`,`Sin ${a}`];
const PROFILES={
  dona:{flavorLabel:'Sabor',flavors:['Vainilla','Chocolate','Red velvet','Fresa','Caramelo','Canela'],groups:[{name:'Glaseado',choices:['Con glaseado','Sin glaseado']},{name:'Chispas',choices:['Con chispas','Sin chispas']}],addons:['Relleno de crema','Relleno de chocolate','Azúcar espolvoreada','Decoración de colores','Trocitos de galleta'],noteLabel:'Notas especiales (opcional)'},
  muffin:{flavorLabel:'Sabor',flavors:['Chocolate','Vainilla','Arándanos','Banana y nueces'],groups:[{name:'Cobertura',choices:['Con cobertura','Sin cobertura']},{name:'Calentado',choices:['Al natural','Calentado']}],addons:['Chispas de chocolate','Relleno de crema','Nueces'],noteLabel:'Notas especiales (opcional)'},
  brownie:{flavorLabel:'Tipo',flavors:['Clásico','Con nueces','Doble chocolate'],groups:[{name:'Calentado',choices:['Al natural','Calentado']},{name:'Corte',choices:['Entero','En porciones']}],addons:['Helado de vainilla','Salsa de chocolate','Dulce de leche'],noteLabel:'Notas especiales (opcional)'},
  galleta:{flavorLabel:'Sabor',flavors:['Chocolate','Vainilla','Red velvet','Avena','Mantequilla'],groups:[{name:'Presentación',choices:['Suelta','En bolsita de regalo']}],addons:['Nueces','Chispas de chocolate','Chispas de colores','Relleno de dulce de leche'],noteLabel:'Notas especiales (opcional)'},
  croissant:{flavorLabel:'Relleno',flavors:['Sin relleno','Chocolate','Jamón y queso','Crema pastelera','Guayaba'],groups:[{name:'Calentado',choices:['Al natural','Calentado']},{name:'Corte',choices:['Entero','Cortado por la mitad']}],addons:['Mantequilla extra','Azúcar glass','Mermelada'],noteLabel:'Notas especiales (opcional)'},
  bizcocho:{flavorLabel:'Sabor',flavors:['Vainilla','Chocolate','Zanahoria','Red velvet','Tres leches'],groups:[{name:'Cobertura',choices:['Merengue','Crema de mantequilla','Chocolate','Sin cobertura']},{name:'Relleno',choices:['Sin relleno','Dulce de leche','Crema pastelera','Mermelada de fresa']}],addons:['Vela de cumpleaños','Decoración de frutas','Letrero decorativo'],noteLabel:'Mensaje o dedicatoria para el bizcocho (opcional)'},
  pan:{flavorLabel:'Tipo',flavors:[],groups:[{name:'Corte',choices:['Entero','Rebanado']},{name:'Tostado',choices:['Al natural','Tostado']}],addons:['Mantequilla','Mermelada','Queso crema'],noteLabel:'Notas especiales (opcional)'},
  bebida:{flavorLabel:'Sabor',flavors:[],groups:[{name:'Azúcar',choices:['Normal','Poca azúcar','Sin azúcar']},{name:'Leche',choices:['Leche entera','Leche deslactosada','Leche de almendras','Sin leche']},{name:'Hielo',choices:['Hielo normal','Poco hielo','Sin hielo']}],addons:['Shot extra de café','Crema batida','Sirope de vainilla','Sirope de caramelo'],noteLabel:'Notas especiales (opcional)'},
  empanada:{flavorLabel:'Variedad',flavors:[],groups:[{name:'Calentado',choices:['Al natural','Calentada']}],addons:['Queso extra','Salsa de ajo','Salsa rosada','Toque picante'],noteLabel:'Notas especiales (opcional)'},
  churro:{flavorLabel:'Sabor',flavors:[],groups:[{name:'Porción',choices:['4 churros','8 churros']},{name:'Salsa para mojar',choices:['Chocolate','Dulce de leche','Sin salsa']}],addons:['Salsa de chocolate extra','Dulce de leche extra','Helado de vainilla','Crema batida'],noteLabel:'Notas especiales (opcional)'},
  cinnamon:{flavorLabel:'Sabor',flavors:[],groups:[{name:'Calentado',choices:['Al natural','Calentado']}],addons:['Glaseado extra','Helado de vainilla','Nueces'],noteLabel:'Notas especiales (opcional)'},
  cheesecake:{flavorLabel:'Sabor',flavors:[],groups:[{name:'Presentación',choices:['Porción en plato','Para llevar en caja']}],addons:['Crema batida','Salsa de chocolate','Galleta triturada'],noteLabel:'Notas especiales (opcional)'},
  postre:{flavorLabel:'Variedad',flavors:[],groups:[{name:'Tamaño',choices:['Porción individual','Flan completo']}],addons:['Crema batida','Dulce de leche extra'],noteLabel:'Notas especiales (opcional)'},
  general:{flavorLabel:'Variedad',flavors:[],groups:[],addons:[],noteLabel:'Notas especiales (opcional)'}
};
function profileFor(p){
  const n=(p.name||'').toLowerCase(), c=(p.category||'').toLowerCase();
  if(c==='churros'||n.includes('churro')) return PROFILES.churro;
  if(c==='cinnamon rolls'||n.includes('cinnamon')) return PROFILES.cinnamon;
  if(c==='cheesecake'||n.includes('cheesecake')) return PROFILES.cheesecake;
  if(c==='postres'||n.includes('flan')) return PROFILES.postre;
  if(c==='donas') return PROFILES.dona;
  if(c==='empanadas'||n.includes('empanada')) return PROFILES.empanada;
  if(n.includes('dona')) return PROFILES.dona;
  if(n.includes('muffin')) return PROFILES.muffin;
  if(n.includes('brownie')) return PROFILES.brownie;
  if(c==='galletas'||n.includes('galleta')) return PROFILES.galleta;
  if(c==='croissants'||n.includes('croissant')) return PROFILES.croissant;
  if(c==='bizcochos'||n.includes('bizcocho')) return PROFILES.bizcocho;
  if(c==='panes'||n.includes('pan ')||n.startsWith('pan')) return PROFILES.pan;
  if(c==='bebidas'||n.includes('café')||n.includes('cafe')) return PROFILES.bebida;
  return PROFILES.general;
}
function defaultFlavors(p){return Array.isArray(p.flavorOptions)?p.flavorOptions:profileFor(p).flavors}
function defaultAddons(p){return Array.isArray(p.addonOptions)?p.addonOptions:profileFor(p).addons}
function defaultGroups(p){return Array.isArray(p.optionGroups)?p.optionGroups:profileFor(p).groups}
function flavorLabelOf(p){return p.flavorLabel||profileFor(p).flavorLabel||'Sabor'}
function noteLabelOf(p){return p.noteLabel||profileFor(p).noteLabel||'Notas especiales (opcional)'}
function variantStock(p, flavor){
  if(!flavor) return Number(p.stock)||0;
  return Number(p.flavorStock?.[flavor] ?? p.stock)||0;
}
/* Texto con TODAS las opciones elegidas de una línea de carrito o de un pedido (compatible con pedidos antiguos). */
function lineChoices(x){
  const c={...(x.choices||{})};
  if(x.icing&&!c['Glaseado'])c['Glaseado']=x.icing;
  if(x.sprinkles&&!c['Chispas'])c['Chispas']=x.sprinkles;
  return c;
}
const choiceExtra=(p,choices)=>Object.values(choices||{}).reduce((t,v)=>t+Number(p?.choicePrices?.[v]||0),0);
const CUSTOM_ADDON_FEE=25; // RD$ por cada extra seleccionado; puedes cambiar este monto aquí.
function lineUnitPrice(line){const p=products.find(item=>item.id===line.id);return (p?.price||0)+Number(line.customizationPrice||((line.addons||[]).length*CUSTOM_ADDON_FEE));}
function lineDetails(x,sep=' · '){
  const parts=[];
  if(x.flavor)parts.push(escapeHTML(x.flavor));
  Object.values(lineChoices(x)).forEach(v=>parts.push(escapeHTML(v)));
  if(x.addons?.length)parts.push('Extras: '+x.addons.map(escapeHTML).join(', '));
  if(x.note)parts.push('Nota: “'+escapeHTML(x.note)+'”');
  return parts.join(sep);
}
