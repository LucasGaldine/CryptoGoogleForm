The main cryptographic implementation is in /frontend/scripts/crypto.js. The zk proof and the contract are in /crypto.

To run the project, run npm start in the terminal. This starts up the server and the local blockchain. It also builds the project in dist.

To focus on the cryptography of the project, we just supply all the data directly to the browser. We do this by running a build script on npm start which builds the dist folder. It copies the neccessary files so that the browser has them. A production application would want to supply secure endpoints instead of supplying all the data directly.

All cryptography related aspects of starting the project are contained in /server/blockchain.js.
