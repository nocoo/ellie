const TEST_DEFAULTS: Record<string, string> = {
	API_KEY: "test-api-key",
	ADMIN_API_KEY: "test-admin-api-key",
	JWT_SECRET: "test-secret-key-for-jwt-hs256",
};

for (const [key, value] of Object.entries(TEST_DEFAULTS)) {
	if (!process.env[key]) {
		process.env[key] = value;
	}
}
