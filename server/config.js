// Shared settings for starting and connecting to the local blockchain.
const host = "127.0.0.1";
const port = 8545;
const chainId = 31337;
const rpcUrl = `http://${host}:${port}`;

module.exports = { host, port, chainId, rpcUrl };
