-- CounselA is a professional-services marketplace only: retire the astrology
-- category that earlier seeds created. Its professionals move to "Other Experts".
UPDATE professionals SET category_id = (SELECT id FROM categories WHERE slug = 'other')
 WHERE category_id = (SELECT id FROM categories WHERE slug = 'spiritual');
DELETE FROM categories WHERE slug = 'spiritual';
UPDATE categories SET sub_specialities = array_replace(sub_specialities, 'Vastu', 'Home Inspection')
 WHERE slug = 'property';
