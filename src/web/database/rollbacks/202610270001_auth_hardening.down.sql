drop table if exists auth_devices;
drop table if exists backup_codes;
drop table if exists totp_secrets;
drop table if exists passkey_credentials;
drop table if exists sessions;

alter table users drop column if exists password_changed_at;
alter table users drop column if exists locked_until;
alter table users drop column if exists failed_attempts;
alter table users drop column if exists password_algorithm;
