
require('dotenv').config({
    path: require('path').join(__dirname, '.env')
});

const mysql = require('mysql2/promise');

// Verificar que las variables de conexión estén configuradas
const variables = [
    'DB_HOST',
    'DB_USER',
    'DB_PASSWORD',
    'DB_NAME'
];

for (const variable of variables) {
    if (!process.env[variable]) {
        throw new Error(
            `Falta configurar ${variable} en el archivo .env`
        );
    }
}

// Crear conexión con MySQL
const conexion = mysql.createPool({
    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    port: Number(process.env.DB_PORT) || 3306,

    waitForConnections: true,
    connectionLimit: 10,
    maxIdle: 10,
    idleTimeout: 60000,
    queueLimit: 0,

    charset: 'utf8mb4',
    enableKeepAlive: true,
    keepAliveInitialDelay: 0
});

// Comprobar conexión
async function verificarConexion() {
    let connection;

    try {
        connection = await conexion.getConnection();

        const [resultado] = await connection.query(
            'SELECT DATABASE() AS base_de_datos'
        );

        console.log('====================================');
        console.log('MONCHI - MYSQL CONECTADO');
        console.log(
            'Base de datos:',
            resultado[0].base_de_datos
        );
        console.log('Servidor:', process.env.DB_HOST);
        console.log('Puerto:', process.env.DB_PORT || 3306);
        console.log('====================================');

        return true;

    } catch (error) {
        console.error('ERROR DE CONEXIÓN MYSQL:');
        console.error(error.message);

        return false;

    } finally {
        if (connection) {
            connection.release();
        }
    }
}

module.exports = conexion;
module.exports.verificarConexion = verificarConexion;
