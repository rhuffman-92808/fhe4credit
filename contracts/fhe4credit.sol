pragma solidity ^0.8.24;

import { FHE, euint32, externalEuint32 } from "@fhevm/solidity/lib/FHE.sol";
import { ZamaEthereumConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

contract CreditScoreOracle is ZamaEthereumConfig {
    
    // Struct to store encrypted credit data
    struct CreditData {
        euint32 encryptedScore;      // Encrypted credit score
        uint256 publicIncome;        // Public income data
        uint256 publicDebt;          // Public debt data
        address owner;               // Owner of the credit data
        uint256 timestamp;           // Timestamp of data creation
        uint32 decryptedScore;       // Decrypted credit score
        bool isVerified;             // Verification status
    }
    
    // Mapping to store credit data by user address
    mapping(address => CreditData) public creditData;
    
    // Array to store all user addresses with credit data
    address[] public users;
    
    // Events for data creation and verification
    event CreditDataCreated(address indexed user);
    event DecryptionVerified(address indexed user, uint32 decryptedScore);
    
    // Constructor to initialize the contract
    constructor() ZamaEthereumConfig() {}
    
    // Function to create encrypted credit data for a user
    function createCreditData(
        externalEuint32 encryptedScore,
        bytes calldata inputProof,
        uint256 publicIncome,
        uint256 publicDebt
    ) external {
        // Check if user already has credit data
        require(creditData[msg.sender].owner == address(0), "Credit data already exists");
        
        // Validate encrypted input
        require(FHE.isInitialized(FHE.fromExternal(encryptedScore, inputProof)), "Invalid encrypted input");
        
        // Store credit data
        creditData[msg.sender] = CreditData({
            encryptedScore: FHE.fromExternal(encryptedScore, inputProof),
            publicIncome: publicIncome,
            publicDebt: publicDebt,
            owner: msg.sender,
            timestamp: block.timestamp,
            decryptedScore: 0,
            isVerified: false
        });
        
        // Allow contract to use the encrypted data
        FHE.allowThis(creditData[msg.sender].encryptedScore);
        
        // Make the encrypted data publicly decryptable
        FHE.makePubliclyDecryptable(creditData[msg.sender].encryptedScore);
        
        // Add user to the users array
        users.push(msg.sender);
        
        // Emit event for data creation
        emit CreditDataCreated(msg.sender);
    }
    
    // Function to verify the decryption of credit score
    function verifyDecryption(
        bytes memory abiEncodedClearValue,
        bytes memory decryptionProof
    ) external {
        // Check if user has credit data
        require(creditData[msg.sender].owner != address(0), "Credit data does not exist");
        // Check if data is not already verified
        require(!creditData[msg.sender].isVerified, "Data already verified");
        
        // Prepare ciphertexts for verification
        bytes32[] memory cts = new bytes32[](1);
        cts[0] = FHE.toBytes32(creditData[msg.sender].encryptedScore);
        
        // Verify decryption proof
        FHE.checkSignatures(cts, abiEncodedClearValue, decryptionProof);
        
        // Decode the clear value
        uint32 decodedValue = abi.decode(abiEncodedClearValue, (uint32));
        
        // Update credit data with decrypted score and verification status
        creditData[msg.sender].decryptedScore = decodedValue;
        creditData[msg.sender].isVerified = true;
        
        // Emit event for decryption verification
        emit DecryptionVerified(msg.sender, decodedValue);
    }
    
    // Function to get the encrypted credit score for a user
    function getEncryptedScore(address user) external view returns (euint32) {
        // Check if user has credit data
        require(creditData[user].owner != address(0), "Credit data does not exist");
        return creditData[user].encryptedScore;
    }
    
    // Function to get credit data for a user
    function getCreditData(address user) external view returns (
        uint256 publicIncome,
        uint256 publicDebt,
        address owner,
        uint256 timestamp,
        bool isVerified,
        uint32 decryptedScore
    ) {
        // Check if user has credit data
        require(creditData[user].owner != address(0), "Credit data does not exist");
        CreditData storage data = creditData[user];
        
        return (
            data.publicIncome,
            data.publicDebt,
            data.owner,
            data.timestamp,
            data.isVerified,
            data.decryptedScore
        );
    }
    
    // Function to get all users with credit data
    function getAllUsers() external view returns (address[] memory) {
        return users;
    }
    
    // Function to check if the contract is available
    function isAvailable() public pure returns (bool) {
        return true;
    }
}