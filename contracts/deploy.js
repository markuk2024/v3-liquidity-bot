const { ethers } = require("hardhat");

async function main() {
  console.log("🚀 Deploying V3LiquidityManager...\n");
  
  // BSC Mainnet addresses
  const POSITION_MANAGER = "0x46A15B0b27311cedF172AB29E4f4766fbE7F4364"; // PancakeSwap V3 Position Manager
  const SWAP_ROUTER = "0x10ED43C718714eb63d5aA57B78B54704E256024E"; // PancakeSwap V3 Router
  
  const [deployer] = await ethers.getSigners();
  console.log("📍 Deploying with account:", deployer.address);
  console.log("💰 Account balance:", (await deployer.getBalance()).toString());
  
  // Deploy contract
  const V3LiquidityManager = await ethers.getContractFactory("V3LiquidityManager");
  const manager = await V3LiquidityManager.deploy(
    POSITION_MANAGER,
    SWAP_ROUTER
  );
  
  await manager.deployed();
  
  console.log("\n✅ V3LiquidityManager deployed successfully!");
  console.log("📄 Contract address:", manager.address);
  console.log("📝 Transaction hash:", manager.deployTransaction.hash);
  
  // Verify on BSCScan
  console.log("\n🔍 To verify on BSCScan:");
  console.log(`npx hardhat verify --network bsc ${manager.address} ${POSITION_MANAGER} ${SWAP_ROUTER}`);
  
  // Save deployment info
  const fs = require("fs");
  const deploymentInfo = {
    network: "bsc",
    contractAddress: manager.address,
    positionManager: POSITION_MANAGER,
    swapRouter: SWAP_ROUTER,
    deployer: deployer.address,
    timestamp: new Date().toISOString()
  };
  
  fs.writeFileSync(
    "deployment-info.json",
    JSON.stringify(deploymentInfo, null, 2)
  );
  
  console.log("\n💾 Deployment info saved to deployment-info.json");
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error("❌ Deployment failed:", error);
    process.exit(1);
  });
