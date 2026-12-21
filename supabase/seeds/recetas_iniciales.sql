-- =====================================================================
-- App familiar · Recetas iniciales (opcional). Ejecuta UNA sola vez.
-- Recetas sencillas para toda la familia, con notas para el más pequeño.
-- =====================================================================
with f as (select id from public.families limit 1)
insert into public.recipes (family_id, name, description, servings, minutes, tags, ingredients, steps, notes)
select f.id, r.name, r.description, r.servings, r.minutes, r.tags, r.ingredients, r.steps, r.notes from f, (values
('Avena con plátano y canela', 'Desayuno calientito y llenador.', 4, 15,
 array['Desayuno','Apta para 1 año','Rápida','Sin sal añadida'],
 array['1 taza avena','3 tazas leche','2 pza plátano','1 rama canela'],
 E'1. Calienta la leche con la canela.\n2. Agrega la avena y cocina 5 a 7 minutos moviendo.\n3. Retira la canela y agrega el plátano machacado.',
 'Para el más pequeño: sin azúcar y tibia. Los grandes pueden agregar nuez picada (al bebé no: puede atragantarse).'),
('Caldo de pollo con verduras', 'Rinde para congelar porciones.', 6, 60,
 array['Comida','Apta para 1 año','Con verduras','Para congelar'],
 array['1 kg pollo en piezas','3 pza zanahoria','2 pza calabacita','1 pza chayote','2 pza papa','1/2 cebolla','2 diente ajo','1 manojo cilantro','1 cdita sal'],
 E'1. Hierve el pollo con la cebolla y el ajo en 3 litros de agua, 30 minutos, quitando la espuma.\n2. Agrega papa, zanahoria y chayote en trozos; 15 minutos.\n3. Agrega calabacita y cilantro; 10 minutos más.\n4. Sazona con sal al final.',
 'Separa la porción del bebé antes de poner sal; deshebra el pollo y aplasta las verduras.'),
('Huevo revuelto con calabacita y jitomate', 'Listo en 15 minutos.', 4, 15,
 array['Desayuno','Cena','Apta para 1 año','Rápida','Con verduras'],
 array['6 pza huevo','1 pza calabacita','1 pza jitomate','1/4 cebolla','1 cda aceite','1 pizca sal'],
 E'1. Sofríe la cebolla en el aceite.\n2. Agrega la calabacita y el jitomate picados; cocina 5 minutos.\n3. Agrega los huevos batidos y mueve hasta que estén bien cocidos.',
 'Para el bebé: huevo bien cocido, sin sal y en trozos pequeños.'),
('Arroz con verduras y pollo deshebrado', 'Plato completo en una olla.', 4, 40,
 array['Comida','Apta para 1 año','Con verduras','Para congelar'],
 array['1 taza arroz','2 taza caldo de pollo','1 pza zanahoria','1/2 taza chícharo','1 pza pechuga de pollo','1/4 cebolla','1 diente ajo','1 cda aceite'],
 E'1. Cuece la pechuga y deshébrala (usa ese caldo).\n2. Sofríe el arroz con la cebolla y el ajo hasta que esté dorado.\n3. Agrega el caldo, la zanahoria en cubitos y el chícharo; tapa y cocina a fuego bajo 20 minutos.\n4. Mezcla con el pollo deshebrado.',
 'Para el bebé: usa caldo sin sal y aplasta un poco las verduras.'),
('Sopa de lentejas', 'Rica en hierro y fibra.', 6, 45,
 array['Comida','Vegetariana','Apta para 1 año','Para congelar'],
 array['2 taza lenteja','1 pza jitomate','1/2 cebolla','1 diente ajo','1 pza zanahoria','1 pza papa','8 taza agua','1 cdita sal'],
 E'1. Lava las lentejas.\n2. Licúa jitomate, cebolla y ajo; sofríe 5 minutos.\n3. Agrega lentejas, agua, zanahoria y papa en cubitos; cocina 35 minutos a fuego medio.\n4. Sazona al final.',
 'Separa la porción del bebé antes de la sal y aplástala con tenedor.'),
('Pescado al horno con papa y brócoli', 'Cena ligera en una sola charola.', 4, 35,
 array['Comida','Cena','Apta para 1 año','Con verduras'],
 array['4 pza filete de pescado','3 pza papa','1 pza brócoli','1 pza limón','2 cda aceite de oliva','1 pizca sal'],
 E'1. Precalienta el horno a 200 °C.\n2. Hornea la papa en rodajas con 1 cda de aceite 15 minutos.\n3. Agrega el pescado y el brócoli, rocía aceite y limón; hornea 15 minutos más.',
 'Antes de dárselo al bebé revisa muy bien que el pescado no tenga espinas.'),
('Tortitas de espinaca con queso', 'Una forma fácil de comer verdura.', 4, 30,
 array['Comida','Cena','Vegetariana','Con verduras'],
 array['1 manojo espinaca','3 pza huevo','100 g queso panela','3 cda harina','1 cda aceite'],
 E'1. Lava, cuece 2 minutos y pica la espinaca; exprímela bien.\n2. Mezcla con el huevo, el queso rallado y la harina.\n3. Forma tortitas y dóralas por ambos lados en poco aceite.',
 'Para el bebé: córtalas en tiras suaves.'),
('Fruta picada con yogur natural', 'Colación sin azúcar añadida.', 4, 5,
 array['Colación','Apta para 1 año','Rápida','Sin sal añadida'],
 array['2 pza plátano','1 taza papaya','1 taza yogur natural'],
 E'1. Pica la fruta en trozos pequeños.\n2. Sirve con el yogur.',
 'Sin miel ni azúcar. Para el bebé, trozos pequeños y blandos.')
) as r(name, description, servings, minutes, tags, ingredients, steps, notes);
