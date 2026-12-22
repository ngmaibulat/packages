export const helpText = `
help: show available commands
info: show database connection details
ping: check db connection
init: create schema
list: list users
add <email> <password>: create user
delete <email>: delete user (alias: del)
chpass <email> <password>: change password for user
check <email> <password>: check user/pass combination

Exit codes: 0 yes or done, 1 no, 2 could not run
`;
