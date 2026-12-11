-- içerik listeleri sort_order, id sırasıyla okunur (BE-25)
ALTER TABLE faq_items ADD KEY ix_faq_items_sort (sort_order, id);
ALTER TABLE flywork_apps ADD KEY ix_flywork_apps_sort (sort_order, id);
ALTER TABLE voices ADD KEY ix_voices_sort (sort_order, id);
