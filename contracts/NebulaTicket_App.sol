pragma solidity ^0.8.24;

import { FHE, euint32, externalEuint32 } from "@fhevm/solidity/lib/FHE.sol";
import { ZamaEthereumConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

contract NebulaTicketApp is ZamaEthereumConfig {
    
    struct TicketData {
        string ticketId;                    
        euint32 encryptedTicket;        
        uint256 publicValue1;          
        uint256 publicValue2;          
        string description;            
        address creator;               
        uint256 timestamp;             
        uint32 decryptedTicket; 
        bool isVerified; 
    }
    

    mapping(string => TicketData) public ticketData;
    
    string[] public ticketIds;
    
    event TicketDataCreated(string indexed ticketId, address indexed creator);
    event DecryptionVerified(string indexed ticketId, uint32 decryptedTicket);
    
    constructor() ZamaEthereumConfig() {
    }
    
    function createTicketData(
        string calldata ticketId,
        string calldata name,
        externalEuint32 encryptedTicket,
        bytes calldata inputProof,
        uint256 publicValue1,
        uint256 publicValue2,
        string calldata description
    ) external {
        require(bytes(ticketData[ticketId].ticketId).length == 0, "Ticket data already exists");
        
        require(FHE.isInitialized(FHE.fromExternal(encryptedTicket, inputProof)), "Invalid encrypted input");
        
        ticketData[ticketId] = TicketData({
            ticketId: name,
            encryptedTicket: FHE.fromExternal(encryptedTicket, inputProof),
            publicValue1: publicValue1,
            publicValue2: publicValue2,
            description: description,
            creator: msg.sender,
            timestamp: block.timestamp,
            decryptedTicket: 0,
            isVerified: false
        });
        
        FHE.allowThis(ticketData[ticketId].encryptedTicket);
        
        FHE.makePubliclyDecryptable(ticketData[ticketId].encryptedTicket);
        
        ticketIds.push(ticketId);
        
        emit TicketDataCreated(ticketId, msg.sender);
    }
    
    function verifyDecryption(
        string calldata ticketId, 
        bytes memory abiEncodedClearValue,
        bytes memory decryptionProof
    ) external {
        require(bytes(ticketData[ticketId].ticketId).length > 0, "Ticket data does not exist");
        require(!ticketData[ticketId].isVerified, "Data already verified");
        
        bytes32[] memory cts = new bytes32[](1);
        cts[0] = FHE.toBytes32(ticketData[ticketId].encryptedTicket);
        
        FHE.checkSignatures(cts, abiEncodedClearValue, decryptionProof);
        
        uint32 decodedValue = abi.decode(abiEncodedClearValue, (uint32));
        
        ticketData[ticketId].decryptedTicket = decodedValue;
        ticketData[ticketId].isVerified = true;
        
        emit DecryptionVerified(ticketId, decodedValue);
    }
    
    function getEncryptedTicket(string calldata ticketId) external view returns (euint32) {
        require(bytes(ticketData[ticketId].ticketId).length > 0, "Ticket data does not exist");
        return ticketData[ticketId].encryptedTicket;
    }
    
    function getTicketData(string calldata ticketId) external view returns (
        string memory name,
        uint256 publicValue1,
        uint256 publicValue2,
        string memory description,
        address creator,
        uint256 timestamp,
        bool isVerified,
        uint32 decryptedTicket
    ) {
        require(bytes(ticketData[ticketId].ticketId).length > 0, "Ticket data does not exist");
        TicketData storage data = ticketData[ticketId];
        
        return (
            data.ticketId,
            data.publicValue1,
            data.publicValue2,
            data.description,
            data.creator,
            data.timestamp,
            data.isVerified,
            data.decryptedTicket
        );
    }
    
    function getAllTicketIds() external view returns (string[] memory) {
        return ticketIds;
    }
    
    function isAvailable() public pure returns (bool) {
        return true;
    }
}