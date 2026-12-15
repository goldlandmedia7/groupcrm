cd D:\CRM\atomic-crm
npx tsc -p tsconfig.app.json --skipLibCheck 2>&1 | findstr /c:"error TS" | head -10