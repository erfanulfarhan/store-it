export interface AppwriteEnv {
  endpoint: string;
  projectId: string;
  apiKey: string;
  databaseId: string;
  usersTableId: string;
  filesTableId: string;
  bucketId: string;
}

const KEYS = {
  endpoint: "NEXT_PUBLIC_APPWRITE_ENDPOINT",
  projectId: "NEXT_PUBLIC_APPWRITE_PROJECT",
  apiKey: "NEXT_APPWRITE_KEY",
  databaseId: "NEXT_PUBLIC_APPWRITE_DATABASE",
  usersTableId: "NEXT_PUBLIC_APPWRITE_USERS_TABLE",
  filesTableId: "NEXT_PUBLIC_APPWRITE_FILES_TABLE",
  bucketId: "NEXT_PUBLIC_APPWRITE_BUCKET",
} as const;

export function readEnv(source: Record<string, string | undefined>): AppwriteEnv {
  const result = {} as AppwriteEnv;
  for (const [field, key] of Object.entries(KEYS)) {
    const value = source[key];
    if (!value) {
      throw new Error(`Missing environment variable ${key}. Run npm run setup.`);
    }
    result[field as keyof AppwriteEnv] = value;
  }
  return result;
}

export const appwriteEnv = (): AppwriteEnv => readEnv(process.env);
