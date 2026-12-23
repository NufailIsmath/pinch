-- WhatsApp chats are stored as devices (id 'wa:<number>'), so the deal hunter covers them too.
alter table devices add column whatsapp jsonb;
