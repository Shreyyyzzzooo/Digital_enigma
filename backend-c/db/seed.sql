\c ctf_platform;

INSERT INTO challenges (zone, title, description, flag, difficulty, base_points, token_cost) VALUES
-- CRYPTOGRAPHY ZONE
('crypto', 'Caesar''s Secret', 'Decrypt this: Khoor, Zruog!', 'CTF{caesar_3_shift}', 1, 100, 10),
('crypto', 'Base64 Trap', 'Decode: Q1RGe2Jhc2U2NF9pc19ub3RfZW5jcnlwdGlvbn0=', 'CTF{base64_is_not_encryption}', 1, 100, 10),
('crypto', 'XOR Wars', 'Key=0x42, Cipher: 0x01 0x27 0x26 0x01 0x2D', 'CTF{xor_magic}', 2, 200, 20),

-- WEB EXPLOITATION ZONE
('web', 'Cookie Monster', 'The admin cookie is hiding something. Check your browser.', 'CTF{cookies_are_delicious}', 1, 100, 10),
('web', 'SQL Injection 101', 'Login with: username='' OR 1=1 --', 'CTF{sqli_bypassed}', 2, 200, 20),
('web', 'XSS Strike', 'Inject a script into the search bar', 'CTF{xss_alert_1}', 2, 200, 20),

-- FORENSICS ZONE
('forensics', 'Hidden in Plain Sight', 'There''s metadata in this file. Use exiftool.', 'CTF{exif_metadata_found}', 1, 100, 10),
('forensics', 'Wireshark Dive', 'Find the password in the packet capture.', 'CTF{packets_dont_lie}', 2, 200, 20),
('forensics', 'Steganography 1', 'Something is hidden in the image LSB.', 'CTF{lsb_stego_win}', 3, 300, 30),

-- DATABASE ZONE
('database', 'Schema Detective', 'Find all table names in this SQLite DB.', 'CTF{schema_master}', 1, 100, 10),
('database', 'Blind SQL', 'True/False only — enumerate the flag char by char.', 'CTF{blind_sqli_patience}', 3, 300, 30),
('database', 'NoSQL Ninja', 'Bypass MongoDB auth with operator injection.', 'CTF{nosql_operator_bypass}', 3, 300, 30);